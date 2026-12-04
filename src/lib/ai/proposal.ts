// Esquema y descripción de la propuesta de triage. Puro: se usa también en componentes de cliente.
import { z } from "zod";
import { TZDate } from "@date-fns/tz";
import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";

const TASK_TZ = "America/Argentina/Cordoba";
export const REMINDER_LEAD_MIN = 15;

const AREA_VALUES = ["comercial", "operaciones", "marca", "personal", "mejora"] as const; // espejo de AREAS en db/schema

const nul = <T extends z.ZodType>(s: T) => z.preprocess((v) => (v === null || v === "" ? undefined : v), s.optional());

export const actionSchema = z.object({
  kind: z.enum(["task", "prospect", "interaction", "note"]),
  title: z.string().trim().min(1).max(300),
  time: nul(z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/)),
  durationMin: nul(z.coerce.number().int().min(5).max(1440)).transform((v) => v ?? 30),
  dueDate: nul(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  priority: nul(z.coerce.number().int().min(1).max(3)),
  area: nul(z.enum(AREA_VALUES)),
  prospectCompany: nul(z.string().trim().max(200)),
  summary: nul(z.string().trim().max(2000)),
  contactName: nul(z.string().trim().max(200)),
  phone: nul(z.string().trim().max(60)),
  city: nul(z.string().trim().max(120)),
  industry: nul(z.string().trim().max(120)),
});
export type TriageAction = z.infer<typeof actionSchema>;
export const MAX_ACTIONS = 3;

export const triageSchema = z.preprocess(
  (v) => (v && typeof v === "object" && !Array.isArray(v) && "kind" in v && !("actions" in v) ? { actions: [v] } : v),
  z.object({ actions: z.array(actionSchema).min(1).max(MAX_ACTIONS) }),
);
export type TriageResult = z.infer<typeof triageSchema>;
export type TriageProposal = TriageResult;

export const KIND_LABEL: Record<TriageAction["kind"], string> = { task: "Tarea", prospect: "Prospecto", interaction: "Interacción", note: "Nota" };

/** Valida lo guardado en ai_proposal (objeto único viejo o lista nueva). */
export function readProposal(v: unknown): TriageResult | null {
  const r = triageSchema.safeParse(v);
  return r.success ? r.data : null;
}

/** Normaliza un teléfono argentino a +54...; null si no parece un teléfono. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim();
  let d = s.replace(/\D/g, "");
  if (d.length < 8) return null;
  if (s.startsWith("+") || s.startsWith("00")) {
    if (s.startsWith("00")) d = d.slice(2);
    return `+${d}`;
  }
  if (d.startsWith("54")) return `+${d}`;
  d = d.replace(/^0+/, "");
  d = d.replace(/^(\d{2,4})15(\d{6,8})$/, "$1$2"); // 0351 15 xxxxxx → sin el 15
  return d.length === 10 ? `+549${d}` : `+54${d}`;
}

const fmtDue = (d: string, today?: string) => (d === today ? "hoy" : d.split("-").reverse().join("/"));

/** Fecha + hora HH:mm en America/Argentina/Cordoba → instante (UTC correcto: 08:00 ART = 11:00 UTC). */
export function zonedInstant(date: string, time: string, tz = TASK_TZ): Date {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  return new Date(new TZDate(y, mo - 1, d, h, mi, 0, tz).getTime());
}

/** Horario de la tarea y su recordatorio (15 min antes; a la hora si falta menos; null si ya pasó). */
export function planSchedule(date: string, time: string, durationMin = 30, now = new Date()) {
  const start = zonedInstant(date, time);
  const end = new Date(start.getTime() + durationMin * 60_000);
  const lead = new Date(start.getTime() - REMINDER_LEAD_MIN * 60_000);
  const remindAt = start.getTime() <= now.getTime() ? null : lead.getTime() > now.getTime() ? lead : start;
  return { start, end, remindAt };
}

const hhmm = (d: Date) => format(new TZDate(d.getTime(), TASK_TZ), "HH:mm");

export function describeAction(p: TriageAction, today?: string, opts?: { remindAt?: Date | null; gcal?: boolean }): string {
  let head = `${KIND_LABEL[p.kind]}: ${p.kind === "prospect" ? p.prospectCompany || p.title : p.title}`;
  if (p.kind === "prospect") {
    const c = [p.contactName, normalizePhone(p.phone)].filter(Boolean).join(", ");
    if (c) head += ` (${c})`;
  } else if (p.kind === "interaction" && p.prospectCompany) head += ` (${p.prospectCompany})`;
  if (p.kind === "task" && p.time) {
    const d = p.dueDate ?? today;
    const when = d ? `${format(parseISO(d), "EEE dd/MM", { locale: es })} ${p.time}` : p.time;
    head += ` · ${when}`;
    if (opts?.remindAt) head += ` · recordatorio ${hhmm(opts.remindAt)}`;
    if (opts?.gcal) head += " · en Google Calendar";
  } else if (p.kind === "task") head += `, ${p.dueDate ? fmtDue(p.dueDate, today) : "hoy"}`;
  else if (p.dueDate) head += `, vence ${fmtDue(p.dueDate, today)}`;
  return head;
}

/** Una línea por acción. */
export function describeProposal(p: TriageResult, today?: string): string {
  return p.actions.map((a) => describeAction(a, today)).join("\n");
}
