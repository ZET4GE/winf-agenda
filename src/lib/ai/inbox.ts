// Triage y aplicación de propuestas sobre inbox_items (usa DB; lo comparten worker y web).
import { and, asc, eq, ilike, inArray } from "drizzle-orm";
import { addDays, format, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import { db } from "@/db";
import { inboxItems, interactions, oauthTokens, prospects, reminders, tasks } from "@/db/schema";
import { todayStr } from "@/lib/dates";
import { ask, AiError } from "./cerebro";
import { buildTriagePrompt, TRIAGE_SYSTEM } from "./triage";
import { describeAction, normalizePhone, planSchedule, readProposal, triageSchema, type TriageAction, type TriageResult } from "./proposal";

export { describeProposal, KIND_LABEL, readProposal } from "./proposal";

export const escapeLike = (s: string) => s.replace(/[%_\\]/g, (c) => "\\" + c);

/** Clasifica un ítem 'new' y guarda la propuesta (status 'proposed'). null = sin IA o falló (queda 'new'). */
export async function triageInbox(inboxId: string): Promise<TriageResult | null> {
  try {
    const [item] = await db.select().from(inboxItems).where(and(eq(inboxItems.id, inboxId), eq(inboxItems.status, "new")));
    const text = item?.rawText ?? item?.transcript;
    if (!item || !text?.trim()) return null;
    const today = todayStr();
    const weekday = format(parseISO(today), "EEEE", { locale: es });
    const companies = await db.select({ company: prospects.company, city: prospects.city }).from(prospects)
      .where(inArray(prospects.stage, ["identified", "contacted", "visit_scheduled", "visited", "quote_sent", "negotiation"]))
      .orderBy(asc(prospects.company)).limit(150);
    const res = await ask({ kind: "triage", model: "haiku", system: TRIAGE_SYSTEM, prompt: buildTriagePrompt(text, today, weekday, companies), json: triageSchema });
    if (!res?.data) return null;
    const proposal = res.data;
    const upd = await db.update(inboxItems).set({ aiProposal: proposal, status: "proposed" })
      .where(and(eq(inboxItems.id, inboxId), eq(inboxItems.status, "new"))).returning({ id: inboxItems.id });
    return upd.length ? proposal : null;
  } catch (e) {
    console.error("[ai] triage falló:", e instanceof AiError ? e.message : e);
    return null;
  }
}

type ProspectRow = { id: string; company: string; contactName: string | null; phone: string | null; city: string | null; industry: string | null };
const prospectCols = { id: prospects.id, company: prospects.company, contactName: prospects.contactName, phone: prospects.phone, city: prospects.city, industry: prospects.industry };

/** Busca una empresa del pipeline: exacta (ILIKE) o, si hay una sola, por coincidencia parcial. */
export async function findProspect(company: string | undefined | null, conn: Pick<typeof db, "select"> = db): Promise<ProspectRow | null> {
  const c = company?.trim();
  if (!c) return null;
  const exact = await conn.select(prospectCols).from(prospects).where(ilike(prospects.company, escapeLike(c))).limit(2);
  if (exact.length >= 1) return exact[0];
  const like = await conn.select(prospectCols).from(prospects).where(ilike(prospects.company, `%${escapeLike(c)}%`)).limit(2);
  return like.length === 1 ? like[0] : null;
}

export type ApplyResult = { ok: true; message: string } | { ok: false; error: string };

const at9 = (d: string) => new Date(`${d}T09:00:00-03:00`);

/** Ejecuta la propuesta (mode 'confirm') o solo archiva como nota (mode 'note'). Reclama el ítem de forma atómica. */
export async function applyInboxProposal(inboxId: string, mode: "confirm" | "note"): Promise<ApplyResult> {
  return db.transaction(async (tx) => {
    const [item] = await tx.update(inboxItems).set({ status: "done", processedAt: new Date() })
      .where(and(eq(inboxItems.id, inboxId), inArray(inboxItems.status, ["new", "proposed"]))).returning();
    if (!item) return { ok: false as const, error: "Ya estaba procesado." };
    const raw = (item.rawText ?? item.transcript ?? "").trim();
    const proposal = readProposal(item.aiProposal);
    const actions = proposal?.actions.filter((a) => a.kind !== "note") ?? [];
    if (mode === "note" || !actions.length) return { ok: true as const, message: "Guardado como nota." };

    const today = todayStr();
    const made = new Map<string, ProspectRow>(); // empresa (minúsculas) → prospecto tocado en esta propuesta
    const done: string[] = [];
    let gcal: boolean | undefined;
    const resolve = async (name: string | null | undefined) => {
      const k = name?.trim().toLowerCase();
      if (!k) return null;
      return made.get(k) ?? (await findProspect(name, tx));
    };
    // Completa contacto/teléfono/ciudad/rubro solo si faltan
    const fill = async (pr: ProspectRow, a: TriageAction) => {
      const patch: Partial<typeof prospects.$inferInsert> = {};
      if (!pr.contactName && a.contactName) patch.contactName = a.contactName;
      if (!pr.phone && normalizePhone(a.phone)) patch.phone = normalizePhone(a.phone);
      if (!pr.city && a.city) patch.city = a.city;
      if (!pr.industry && a.industry) patch.industry = a.industry;
      if (Object.keys(patch).length) await tx.update(prospects).set({ ...patch, updatedAt: new Date() }).where(eq(prospects.id, pr.id));
      return { ...pr, ...patch } as ProspectRow;
    };

    for (const a of actions) {
      if (a.kind === "prospect") {
        const company = (a.prospectCompany || a.title).slice(0, 200);
        const phone = normalizePhone(a.phone);
        let pr = await resolve(company);
        if (pr) {
          pr = await fill(pr, a);
          done.push(`Prospecto: ${pr.company} (ya existía${pr.contactName || pr.phone ? `; ${[pr.contactName, pr.phone].filter(Boolean).join(", ")}` : ""})`);
        } else {
          const [row] = await tx.insert(prospects).values({
            company, contactName: a.contactName ?? null, phone, city: a.city ?? null, industry: a.industry ?? null,
            need: a.summary ?? raw.slice(0, 2000), source: "bandeja",
            nextAction: "Primer contacto", nextActionAt: at9(format(addDays(parseISO(today), 1), "yyyy-MM-dd")),
          }).returning(prospectCols);
          pr = row;
          const c = [a.contactName, phone].filter(Boolean).join(", ");
          done.push(`Prospecto: ${company}${c ? ` (${c})` : ""}`);
        }
        made.set(company.toLowerCase(), pr);
        if (a.prospectCompany) made.set(a.prospectCompany.toLowerCase(), pr);
      } else if (a.kind === "interaction") {
        const pr = await resolve(a.prospectCompany);
        if (pr) {
          await tx.insert(interactions).values({ prospectId: pr.id, kind: "note", summary: (a.summary || a.title || raw).slice(0, 5000) });
          await tx.update(prospects).set({ lastContactAt: new Date(), updatedAt: new Date() }).where(eq(prospects.id, pr.id));
          done.push(`Interacción: ${pr.company}`);
        } else {
          await tx.insert(tasks).values({ title: a.title.slice(0, 300), notes: a.summary ?? null, dueDate: a.dueDate ?? today, priority: a.priority ?? 2, area: a.area ?? "comercial" });
          done.push(`${describeAction({ ...a, kind: "task" }, today)} (no encontré la empresa)`);
        }
      } else {
        const pr = await resolve(a.prospectCompany);
        const due = a.dueDate ?? today;
        const sch = a.time ? planSchedule(due, a.time, a.durationMin) : null;
        const [task] = await tx.insert(tasks).values({
          title: a.title.slice(0, 300), notes: a.summary ?? null, dueDate: due,
          priority: a.priority ?? 2, area: a.area ?? "comercial", prospectId: pr?.id ?? null,
          scheduledStart: sch?.start ?? null, scheduledEnd: sch?.end ?? null,
        }).returning({ id: tasks.id });
        if (sch?.remindAt) {
          await tx.insert(reminders).values({ taskId: task.id, remindAt: sch.remindAt, message: `${a.title.slice(0, 280)} (${a.time})`, channel: "telegram" });
        }
        if (sch) gcal ??= (await tx.select({ p: oauthTokens.provider }).from(oauthTokens).where(eq(oauthTokens.provider, "google"))).length > 0;
        // La acción con fecha (o el prospecto recién creado) queda como próxima acción del prospecto
        if (pr && (a.dueDate || made.has(pr.company.toLowerCase()))) {
          await tx.update(prospects).set({ nextAction: a.title.slice(0, 300), nextActionAt: sch?.start ?? at9(due), updatedAt: new Date() }).where(eq(prospects.id, pr.id));
        }
        done.push(describeAction(a, today, { remindAt: sch?.remindAt, gcal: Boolean(sch && gcal) }));
      }
    }
    return { ok: true as const, message: done.join(" · ") };
  });
}
