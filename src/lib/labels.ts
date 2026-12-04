// Etiquetas en español y clases Tailwind (modo oscuro) para enums del dominio.
// Las clases son strings completos y literales para que Tailwind los detecte.
import type { TaskStatus, Stage, Area, Horizon, InteractionKind } from "@/db/types";

export type Tone = { label: string; badge: string; dot: string };

export const TASK_STATUS_LABELS: Record<TaskStatus, Tone> = {
  todo: { label: "Por hacer", badge: "border border-filete text-niebla", dot: "bg-tenue" },
  doing: { label: "En curso", badge: "border border-filete text-niebla", dot: "bg-iris" },
  waiting: { label: "Esperando", badge: "border border-filete text-niebla", dot: "bg-ambar" },
  done: { label: "Hecha", badge: "border border-filete text-niebla", dot: "bg-pulso" },
  cancelled: { label: "Cancelada", badge: "border border-filete text-niebla", dot: "bg-tenue" },
};

export const STAGE_LABELS: Record<Stage, Tone> = {
  identified: { label: "Identificado", badge: "border border-filete text-niebla", dot: "bg-tenue" },
  contacted: { label: "Contactado", badge: "border border-filete text-niebla", dot: "bg-niebla" },
  visit_scheduled: { label: "Visita agendada", badge: "border border-filete text-niebla", dot: "bg-iris" },
  visited: { label: "Visitado", badge: "border border-filete text-niebla", dot: "bg-iris" },
  quote_sent: { label: "Presupuesto enviado", badge: "border border-filete text-niebla", dot: "bg-ambar" },
  negotiation: { label: "Negociación", badge: "border border-filete text-niebla", dot: "bg-ambar" },
  won: { label: "Ganado", badge: "border border-filete text-niebla", dot: "bg-pulso" },
  lost: { label: "Perdido", badge: "border border-filete text-niebla", dot: "bg-rojo" },
};

export const AREA_LABELS: Record<Area, Tone> = {
  comercial: { label: "Comercial", badge: "border border-filete text-niebla", dot: "bg-iris" },
  operaciones: { label: "Operaciones", badge: "border border-filete text-niebla", dot: "bg-niebla" },
  marca: { label: "Marca", badge: "border border-filete text-niebla", dot: "bg-iris" },
  personal: { label: "Personal", badge: "border border-filete text-niebla", dot: "bg-ambar" },
  mejora: { label: "Mejora", badge: "border border-filete text-niebla", dot: "bg-iris" },
};

export const HORIZON_LABELS: Record<Horizon, Tone> = {
  corto: { label: "Corto plazo", badge: "border border-filete text-niebla", dot: "bg-niebla" },
  mediano: { label: "Mediano plazo", badge: "border border-filete text-niebla", dot: "bg-tenue" },
  largo: { label: "Largo plazo", badge: "border border-filete text-niebla", dot: "bg-iris" },
};

/** 1 alta · 2 media · 3 baja */
export const TASK_PRIORITY_LABELS: Record<1 | 2 | 3, Tone> = {
  1: { label: "Alta", badge: "border border-filete text-niebla", dot: "bg-rojo" },
  2: { label: "Media", badge: "border border-filete text-niebla", dot: "bg-ambar" },
  3: { label: "Baja", badge: "border border-filete text-niebla", dot: "bg-tenue" },
};

/** Prioridad de prospecto A/B/C */
export const PROSPECT_PRIORITY_LABELS: Record<"A" | "B" | "C", Tone> = {
  A: { label: "Prioridad A", badge: "border border-filete text-titulo", dot: "bg-niebla" },
  B: { label: "Prioridad B", badge: "border border-filete text-niebla", dot: "bg-tenue" },
  C: { label: "Prioridad C", badge: "border border-filete text-tenue", dot: "bg-tenue" },
};

export const INTERACTION_LABELS: Record<InteractionKind, Tone> = {
  call: { label: "Llamada", badge: "border border-filete text-niebla", dot: "bg-niebla" },
  whatsapp: { label: "WhatsApp", badge: "border border-filete text-niebla", dot: "bg-pulso" },
  visit: { label: "Visita", badge: "border border-filete text-niebla", dot: "bg-iris" },
  email: { label: "Email", badge: "border border-filete text-niebla", dot: "bg-ambar" },
  note: { label: "Nota", badge: "border border-filete text-niebla", dot: "bg-tenue" },
};

export const KR_KIND_LABELS = { actividad: "Actividad", resultado: "Resultado" } as const;

// Helpers de acceso seguro (aceptan string cualquiera)
export const taskStatusLabel = (s: string) => TASK_STATUS_LABELS[s as TaskStatus]?.label ?? s;
export const stageLabel = (s: string) => STAGE_LABELS[s as Stage]?.label ?? s;
export const areaLabel = (s: string) => AREA_LABELS[s as Area]?.label ?? s;
export const horizonLabel = (s: string) => HORIZON_LABELS[s as Horizon]?.label ?? s;
export const interactionLabel = (s: string) => INTERACTION_LABELS[s as InteractionKind]?.label ?? s;
export const priorityLabel = (p: number) => TASK_PRIORITY_LABELS[p as 1 | 2 | 3]?.label ?? String(p);

export const STAGE_ORDER: Stage[] = [
  "identified", "contacted", "visit_scheduled", "visited", "quote_sent", "negotiation", "won", "lost",
];
