// Detectores determinísticos de "atrasado/estancado". SQL puro, sin IA. Ver detectors.test.ts.
import { sql } from "drizzle-orm";
import { db } from "./index";
import { listKrsWithPace } from "./krs";
import { todayStr, TZ } from "@/lib/dates";

export type AlertKind =
  | "task_doing_stale"
  | "task_overdue"
  | "task_undated_old"
  | "task_waiting_stale"
  | "prospect_no_next_action"
  | "prospect_next_action_overdue"
  | "quote_stale"
  | "kr_behind"
  | "inbox_stale";

export type Alert = {
  kind: AlertKind;
  severity: "high" | "medium" | "low";
  entityType: "task" | "prospect" | "kr" | "inbox";
  entityId: string;
  title: string;
  detail: string;
  /** días de atraso/inactividad, cuando aplica */
  days: number | null;
};

type Row = Record<string, unknown>;
const rows = async (q: ReturnType<typeof sql>) => (await db.execute(q)) as unknown as Row[];
const num = (v: unknown) => (v == null ? null : Math.floor(Number(v)));
const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;

/** Tarea en curso sin actividad hace más de 3 días */
export async function detectDoingStale(): Promise<Alert[]> {
  const r = await rows(sql`
    select id, title, extract(epoch from (now() - last_activity_at)) / 86400 as days
    from tasks
    where status = 'doing' and last_activity_at < now() - interval '3 days'
    order by last_activity_at`);
  return r.map((x) => ({
    kind: "task_doing_stale", severity: "medium", entityType: "task", entityId: String(x.id), title: String(x.title),
    days: num(x.days), detail: `En curso sin actividad hace ${plural(num(x.days)!, "día", "días")}`,
  }));
}

/** Tarea por hacer vencida (due_date < hoy) */
export async function detectOverdue(today = todayStr()): Promise<Alert[]> {
  const r = await rows(sql`
    select id, title, (${today}::date - due_date) as days
    from tasks
    where status = 'todo' and due_date < ${today}::date
    order by due_date`);
  return r.map((x) => ({
    kind: "task_overdue", severity: "high", entityType: "task", entityId: String(x.id), title: String(x.title),
    days: num(x.days), detail: `Vencida hace ${plural(num(x.days)!, "día", "días")}`,
  }));
}

/** Tarea por hacer sin fecha, creada hace más de 14 días */
export async function detectUndatedOld(): Promise<Alert[]> {
  const r = await rows(sql`
    select id, title, extract(epoch from (now() - created_at)) / 86400 as days
    from tasks
    where status = 'todo' and due_date is null and created_at < now() - interval '14 days'
    order by created_at`);
  return r.map((x) => ({
    kind: "task_undated_old", severity: "low", entityType: "task", entityId: String(x.id), title: String(x.title),
    days: num(x.days), detail: `Sin fecha hace ${plural(num(x.days)!, "día", "días")}`,
  }));
}

/** Tarea esperando respuesta hace más de 5 días */
export async function detectWaitingStale(): Promise<Alert[]> {
  const r = await rows(sql`
    select id, title, extract(epoch from (now() - last_activity_at)) / 86400 as days
    from tasks
    where status = 'waiting' and last_activity_at < now() - interval '5 days'
    order by last_activity_at`);
  return r.map((x) => ({
    kind: "task_waiting_stale", severity: "medium", entityType: "task", entityId: String(x.id), title: String(x.title),
    days: num(x.days), detail: `Esperando hace ${plural(num(x.days)!, "día", "días")}`,
  }));
}

/**
 * Prospecto activo (contactado → negociación) sin próxima acción, o cualquier prospecto
 * abierto con próxima acción vencida. Los "identificados" sin acción no alertan (son la lista fría).
 */
export async function detectProspectNextAction(today = todayStr()): Promise<Alert[]> {
  const r = await rows(sql`
    select id, company, stage, next_action, next_action_at,
      case when next_action_at is null then null
           else (${today}::date - (next_action_at at time zone ${TZ})::date) end as days
    from prospects
    where stage not in ('won', 'lost')
      and (
        (stage <> 'identified' and (coalesce(trim(next_action), '') = '' or next_action_at is null))
        or (next_action_at is not null and (next_action_at at time zone ${TZ})::date < ${today}::date)
      )
    order by next_action_at nulls first, company`);
  return r.map((x) => {
    const missing = x.next_action_at == null || String(x.next_action ?? "").trim() === "";
    const days = num(x.days);
    return {
      kind: missing ? "prospect_no_next_action" : "prospect_next_action_overdue",
      severity: missing ? "high" : "medium",
      entityType: "prospect", entityId: String(x.id), title: String(x.company), days: missing ? null : days,
      detail: missing ? "Sin próxima acción definida" : `Próxima acción vencida hace ${plural(days!, "día", "días")}`,
    } as Alert;
  });
}

/** Presupuesto enviado sin contacto hace más de 7 días */
export async function detectQuoteStale(): Promise<Alert[]> {
  const r = await rows(sql`
    select id, company, extract(epoch from (now() - coalesce(last_contact_at, updated_at))) / 86400 as days
    from prospects
    where stage = 'quote_sent' and coalesce(last_contact_at, updated_at) < now() - interval '7 days'
    order by coalesce(last_contact_at, updated_at)`);
  return r.map((x) => ({
    kind: "quote_stale", severity: "high", entityType: "prospect", entityId: String(x.id), title: String(x.company),
    days: num(x.days), detail: `Presupuesto enviado sin contacto hace ${plural(num(x.days)!, "día", "días")}`,
  }));
}

/** KR atrasado respecto del tiempo transcurrido del objetivo (objetivos activos) */
export async function detectKrBehind(): Promise<Alert[]> {
  const krs = await listKrsWithPace({ onlyActiveGoals: true });
  return krs
    .filter((k) => k.behind)
    .map((k) => ({
      kind: "kr_behind", severity: "medium", entityType: "kr", entityId: k.id, title: k.title, days: null,
      detail: `${Math.round(k.progress * 100)}% de avance vs ${Math.round(k.expected * 100)}% esperado (${k.goalTitle})`,
    }) as Alert);
}

/** Captura sin procesar hace más de 24 h */
export async function detectInboxStale(): Promise<Alert[]> {
  const r = await rows(sql`
    select id, coalesce(raw_text, transcript, '(audio)') as text, extract(epoch from (now() - created_at)) / 3600 as hours
    from inbox_items
    where status = 'new' and created_at < now() - interval '24 hours'
    order by created_at`);
  return r.map((x) => ({
    kind: "inbox_stale", severity: "low", entityType: "inbox", entityId: String(x.id),
    title: String(x.text).slice(0, 120), days: Math.floor(Number(x.hours) / 24),
    detail: `Sin procesar hace ${plural(Math.floor(Number(x.hours)), "hora", "horas")}`,
  }));
}

const RANK = { high: 0, medium: 1, low: 2 } as const;

export async function getAlerts(): Promise<Alert[]> {
  const all = (
    await Promise.all([
      detectOverdue(), detectDoingStale(), detectWaitingStale(), detectUndatedOld(),
      detectProspectNextAction(), detectQuoteStale(), detectKrBehind(), detectInboxStale(),
    ])
  ).flat();
  return all.sort((a, b) => RANK[a.severity] - RANK[b.severity] || (b.days ?? 0) - (a.days ?? 0));
}
