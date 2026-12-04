// Esquema y descripción de la propuesta de triage. Puro: se usa también en componentes de cliente.
import { z } from "zod";

const AREA_VALUES = ["comercial", "operaciones", "marca", "personal", "mejora"] as const; // espejo de AREAS en db/schema

const nul = <T extends z.ZodType>(s: T) => z.preprocess((v) => (v === null || v === "" ? undefined : v), s.optional());

export const triageSchema = z.object({
  kind: z.enum(["task", "prospect", "interaction", "note"]),
  title: z.string().trim().min(1).max(300),
  dueDate: nul(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  priority: nul(z.coerce.number().int().min(1).max(3)),
  area: nul(z.enum(AREA_VALUES)),
  prospectCompany: nul(z.string().trim().max(200)),
  summary: nul(z.string().trim().max(2000)),
});
export type TriageProposal = z.infer<typeof triageSchema>;

export const KIND_LABEL: Record<TriageProposal["kind"], string> = { task: "Tarea", prospect: "Prospecto", interaction: "Interacción", note: "Nota" };

/** Valida lo guardado en ai_proposal (puede venir de otra versión). */
export function readProposal(v: unknown): TriageProposal | null {
  const r = triageSchema.safeParse(v);
  return r.success ? r.data : null;
}

export function describeProposal(p: TriageProposal): string {
  const bits = [`${KIND_LABEL[p.kind]}: ${p.title}`];
  if (p.prospectCompany) bits.push(p.prospectCompany);
  if (p.dueDate) bits.push(`vence ${p.dueDate.split("-").reverse().join("/")}`);
  return bits.join(" · ");
}
