// Triage y aplicación de propuestas sobre inbox_items (usa DB; lo comparten worker y web).
import { and, asc, eq, ilike, inArray } from "drizzle-orm";
import { addDays, format, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import { db } from "@/db";
import { inboxItems, interactions, prospects, tasks } from "@/db/schema";
import { todayStr } from "@/lib/dates";
import { ask, AiError } from "./cerebro";
import { buildTriagePrompt, TRIAGE_SYSTEM } from "./triage";
import { readProposal, triageSchema, type TriageProposal } from "./proposal";

export { describeProposal, KIND_LABEL, readProposal } from "./proposal";

export const escapeLike = (s: string) => s.replace(/[%_\\]/g, (c) => "\\" + c);

/** Clasifica un ítem 'new' y guarda la propuesta (status 'proposed'). null = sin IA o falló (queda 'new'). */
export async function triageInbox(inboxId: string): Promise<TriageProposal | null> {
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

export async function findProspect(company: string | undefined | null) {
  const c = company?.trim();
  if (!c) return null;
  const exact = await db.select({ id: prospects.id, company: prospects.company }).from(prospects).where(ilike(prospects.company, escapeLike(c))).limit(2);
  if (exact.length === 1) return exact[0];
  const like = await db.select({ id: prospects.id, company: prospects.company }).from(prospects).where(ilike(prospects.company, `%${escapeLike(c)}%`)).limit(2);
  return like.length === 1 ? like[0] : null;
}

export type ApplyResult = { ok: true; message: string } | { ok: false; error: string };

/** Ejecuta la propuesta (mode 'confirm') o solo archiva como nota (mode 'note'). Reclama el ítem de forma atómica. */
export async function applyInboxProposal(inboxId: string, mode: "confirm" | "note"): Promise<ApplyResult> {
  return db.transaction(async (tx) => {
    const [item] = await tx.update(inboxItems).set({ status: "done", processedAt: new Date() })
      .where(and(eq(inboxItems.id, inboxId), inArray(inboxItems.status, ["new", "proposed"]))).returning();
    if (!item) return { ok: false as const, error: "Ya estaba procesado." };
    const raw = (item.rawText ?? item.transcript ?? "").trim();
    const p = readProposal(item.aiProposal);
    if (mode === "note" || !p || p.kind === "note") return { ok: true as const, message: "Guardado como nota." };

    if (p.kind === "task" || p.kind === "interaction") {
      const pr = await findProspect(p.prospectCompany);
      if (p.kind === "interaction" && pr) {
        await tx.insert(interactions).values({ prospectId: pr.id, kind: "note", summary: (p.summary || p.title || raw).slice(0, 5000) });
        return { ok: true as const, message: `Interacción registrada en ${pr.company}.` };
      }
      await tx.insert(tasks).values({
        title: p.title.slice(0, 300), notes: p.summary ?? null, dueDate: p.dueDate ?? null,
        priority: p.priority ?? 2, area: p.area ?? "comercial", prospectId: pr?.id ?? null,
      });
      return { ok: true as const, message: p.kind === "interaction" ? "No encontré esa empresa: la dejé como tarea." : "Tarea creada." };
    }
    // prospect
    const company = (p.prospectCompany || p.title).slice(0, 200);
    const nextAction = "Primer contacto";
    const nextActionAt = new Date(`${format(addDays(parseISO(todayStr()), 1), "yyyy-MM-dd")}T09:00:00-03:00`);
    const [ex] = await tx.select({ id: prospects.id }).from(prospects).where(ilike(prospects.company, escapeLike(company))).limit(1);
    if (ex) return { ok: true as const, message: `${company} ya existe en el pipeline.` };
    await tx.insert(prospects).values({ company, need: p.summary ?? raw.slice(0, 2000), source: "bandeja", nextAction, nextActionAt });
    return { ok: true as const, message: `Prospecto creado: ${company}.` };
  });
}
