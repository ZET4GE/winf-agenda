// Esquema y descripción de la propuesta de triage. Puro: se usa también en componentes de cliente.
import { z } from "zod";

const AREA_VALUES = ["comercial", "operaciones", "marca", "personal", "mejora"] as const; // espejo de AREAS en db/schema

const nul = <T extends z.ZodType>(s: T) => z.preprocess((v) => (v === null || v === "" ? undefined : v), s.optional());

export const actionSchema = z.object({
  kind: z.enum(["task", "prospect", "interaction", "note"]),
  title: z.string().trim().min(1).max(300),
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

export function describeAction(p: TriageAction, today?: string): string {
  let head = `${KIND_LABEL[p.kind]}: ${p.kind === "prospect" ? p.prospectCompany || p.title : p.title}`;
  if (p.kind === "prospect") {
    const c = [p.contactName, normalizePhone(p.phone)].filter(Boolean).join(", ");
    if (c) head += ` (${c})`;
  } else if (p.kind === "interaction" && p.prospectCompany) head += ` (${p.prospectCompany})`;
  if (p.kind === "task") head += `, ${p.dueDate ? fmtDue(p.dueDate, today) : "hoy"}`;
  else if (p.dueDate) head += `, vence ${fmtDue(p.dueDate, today)}`;
  return head;
}

/** Una línea por acción. */
export function describeProposal(p: TriageResult, today?: string): string {
  return p.actions.map((a) => describeAction(a, today)).join("\n");
}
