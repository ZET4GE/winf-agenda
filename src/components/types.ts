// Tipos de datos que consumen los componentes (solo tipos: seguro para cliente).
export type {
  Task, Goal, KeyResult, Prospect, InboxItem, Interaction, TaskWithLinks, KrWithPace, GoalWithKrs, ProspectDetail, Alert,
} from "@/db/queries";
export type { ActionResult } from "@/app/actions";

export function actionError(r: unknown): string | null {
  if (r && typeof r === "object" && "ok" in r && (r as { ok: unknown }).ok === false) {
    return (r as { error?: string }).error ?? "No se pudo guardar. Probá de nuevo.";
  }
  return null;
}
