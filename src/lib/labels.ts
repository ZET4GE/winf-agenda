// Etiquetas en español y clases Tailwind (modo oscuro) para enums del dominio.
// Las clases son strings completos y literales para que Tailwind los detecte.
import type { TaskStatus, Stage, Area, Horizon, InteractionKind } from "@/db/types";

export type Tone = { label: string; badge: string; dot: string };

export const TASK_STATUS_LABELS: Record<TaskStatus, Tone> = {
  todo: { label: "Por hacer", badge: "bg-slate-500/15 text-slate-300 ring-1 ring-slate-500/30", dot: "bg-slate-400" },
  doing: { label: "En curso", badge: "bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/30", dot: "bg-teal-400" },
  waiting: { label: "Esperando", badge: "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30", dot: "bg-amber-400" },
  done: { label: "Hecha", badge: "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30", dot: "bg-emerald-400" },
  cancelled: { label: "Cancelada", badge: "bg-zinc-500/15 text-zinc-400 ring-1 ring-zinc-500/30", dot: "bg-zinc-500" },
};

export const STAGE_LABELS: Record<Stage, Tone> = {
  identified: { label: "Identificado", badge: "bg-slate-500/15 text-slate-300 ring-1 ring-slate-500/30", dot: "bg-slate-400" },
  contacted: { label: "Contactado", badge: "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30", dot: "bg-sky-400" },
  visit_scheduled: { label: "Visita agendada", badge: "bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30", dot: "bg-indigo-400" },
  visited: { label: "Visitado", badge: "bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30", dot: "bg-violet-400" },
  quote_sent: { label: "Presupuesto enviado", badge: "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30", dot: "bg-amber-400" },
  negotiation: { label: "Negociación", badge: "bg-orange-500/15 text-orange-300 ring-1 ring-orange-500/30", dot: "bg-orange-400" },
  won: { label: "Ganado", badge: "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30", dot: "bg-emerald-400" },
  lost: { label: "Perdido", badge: "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30", dot: "bg-rose-400" },
};

export const AREA_LABELS: Record<Area, Tone> = {
  comercial: { label: "Comercial", badge: "bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/30", dot: "bg-teal-400" },
  operaciones: { label: "Operaciones", badge: "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30", dot: "bg-sky-400" },
  marca: { label: "Marca", badge: "bg-fuchsia-500/15 text-fuchsia-300 ring-1 ring-fuchsia-500/30", dot: "bg-fuchsia-400" },
  personal: { label: "Personal", badge: "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30", dot: "bg-amber-400" },
  mejora: { label: "Mejora", badge: "bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30", dot: "bg-violet-400" },
};

export const HORIZON_LABELS: Record<Horizon, Tone> = {
  corto: { label: "Corto plazo", badge: "bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/30", dot: "bg-teal-400" },
  mediano: { label: "Mediano plazo", badge: "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30", dot: "bg-sky-400" },
  largo: { label: "Largo plazo", badge: "bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30", dot: "bg-indigo-400" },
};

/** 1 alta · 2 media · 3 baja */
export const TASK_PRIORITY_LABELS: Record<1 | 2 | 3, Tone> = {
  1: { label: "Alta", badge: "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30", dot: "bg-rose-400" },
  2: { label: "Media", badge: "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30", dot: "bg-amber-400" },
  3: { label: "Baja", badge: "bg-slate-500/15 text-slate-300 ring-1 ring-slate-500/30", dot: "bg-slate-400" },
};

/** Prioridad de prospecto A/B/C */
export const PROSPECT_PRIORITY_LABELS: Record<"A" | "B" | "C", Tone> = {
  A: { label: "Prioridad A", badge: "bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/30", dot: "bg-teal-400" },
  B: { label: "Prioridad B", badge: "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30", dot: "bg-sky-400" },
  C: { label: "Prioridad C", badge: "bg-slate-500/15 text-slate-300 ring-1 ring-slate-500/30", dot: "bg-slate-400" },
};

export const INTERACTION_LABELS: Record<InteractionKind, Tone> = {
  call: { label: "Llamada", badge: "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30", dot: "bg-sky-400" },
  whatsapp: { label: "WhatsApp", badge: "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30", dot: "bg-emerald-400" },
  visit: { label: "Visita", badge: "bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30", dot: "bg-violet-400" },
  email: { label: "Email", badge: "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30", dot: "bg-amber-400" },
  note: { label: "Nota", badge: "bg-slate-500/15 text-slate-300 ring-1 ring-slate-500/30", dot: "bg-slate-400" },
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
