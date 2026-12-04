// Lecturas. Devuelven objetos planos. Solo para usar en servidor.
import { and, asc, desc, eq, ilike, inArray, lt, lte, notInArray, or, sql, count } from "drizzle-orm";
import { db } from "./index";
import { goals, inboxItems, interactions, keyResults, prospects, tasks, PROSPECT_STAGES } from "./schema";
import type { Task, Goal, KeyResult, Prospect, InboxItem } from "./schema";
import { listKrsWithPace, type KrWithPace } from "./krs";
import { todayStr, TZ } from "@/lib/dates";
import type { TaskStatus, Stage, Area } from "./types";

export type { Task, Goal, KeyResult, Prospect, InboxItem };
export type { TaskStatus, Stage, Area, Horizon, InteractionKind } from "./types";
export type Interaction = typeof interactions.$inferSelect;
export type TaskWithLinks = Task & { goalTitle: string | null; prospectCompany: string | null };
export type { KrWithPace };
export { listKrsWithPace };
export type GoalWithKrs = Goal & { krs: KrWithPace[] };
export type ProspectDetail = Prospect & { interactions: Interaction[]; tasks: Task[] };
export type PipelineRow = { stage: Stage; count: number; estValue: number };
export type TodayData = {
  date: string;
  overdue: Task[];
  dueToday: Task[];
  doing: Task[];
  prospectsDue: Prospect[];
  inboxNew: number;
  krs: KrWithPace[];
};

export { getAlerts } from "./detectors";
export type { Alert } from "./detectors";

const OPEN_STATUSES: TaskStatus[] = ["todo", "doing", "waiting"];
const CLOSED_STAGES: Stage[] = ["won", "lost"];
const taskOrder = [sql`${tasks.dueDate} asc nulls last`, asc(tasks.priority), asc(tasks.createdAt)] as const;

export async function getToday(): Promise<TodayData> {
  const date = todayStr();
  const notSnoozed = or(sql`${tasks.snoozedUntil} is null`, lte(tasks.snoozedUntil, sql`now()`));
  const open = inArray(tasks.status, OPEN_STATUSES);
  const [overdue, dueToday, doing, prospectsDue, inbox, krs] = await Promise.all([
    db.select().from(tasks).where(and(open, notSnoozed, lt(tasks.dueDate, date))).orderBy(...taskOrder),
    db.select().from(tasks).where(and(open, notSnoozed, eq(tasks.dueDate, date))).orderBy(...taskOrder),
    db.select().from(tasks).where(eq(tasks.status, "doing")).orderBy(desc(tasks.lastActivityAt)),
    db
      .select()
      .from(prospects)
      .where(and(
        notInArray(prospects.stage, CLOSED_STAGES),
        sql`${prospects.nextActionAt} is not null`,
        sql`(${prospects.nextActionAt} at time zone ${TZ})::date <= ${date}::date`,
      ))
      .orderBy(asc(prospects.nextActionAt), asc(prospects.priority)),
    db.select({ n: count() }).from(inboxItems).where(eq(inboxItems.status, "new")),
    listKrsWithPace({ onlyActiveGoals: true }),
  ]);
  return { date, overdue, dueToday, doing, prospectsDue, inboxNew: inbox[0]?.n ?? 0, krs };
}

export async function listTasks(filter: { status?: TaskStatus[]; area?: Area; q?: string } = {}): Promise<TaskWithLinks[]> {
  const conds = [];
  if (filter.status?.length) conds.push(inArray(tasks.status, filter.status));
  if (filter.area) conds.push(eq(tasks.area, filter.area));
  if (filter.q?.trim()) {
    const q = `%${filter.q.trim().replace(/[%_\\]/g, (c) => "\\" + c)}%`;
    conds.push(or(ilike(tasks.title, q), ilike(tasks.notes, q)));
  }
  const rows = await db
    .select({ task: tasks, goalTitle: goals.title, prospectCompany: prospects.company })
    .from(tasks)
    .leftJoin(goals, eq(goals.id, tasks.goalId))
    .leftJoin(prospects, eq(prospects.id, tasks.prospectId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(...taskOrder);
  return rows.map((r) => ({ ...r.task, goalTitle: r.goalTitle, prospectCompany: r.prospectCompany }));
}

export async function listGoals(): Promise<GoalWithKrs[]> {
  const [goalRows, krs] = await Promise.all([
    db.select().from(goals).orderBy(asc(goals.status), asc(goals.periodEnd), asc(goals.title)),
    listKrsWithPace(),
  ]);
  return goalRows.map((g) => ({ ...g, krs: krs.filter((k) => k.goalId === g.id) }));
}

export async function listProspects(filter: { stage?: Stage; priority?: "A" | "B" | "C"; q?: string } = {}): Promise<Prospect[]> {
  const conds = [];
  if (filter.stage) conds.push(eq(prospects.stage, filter.stage));
  if (filter.priority) conds.push(eq(prospects.priority, filter.priority));
  if (filter.q?.trim()) {
    const q = `%${filter.q.trim().replace(/[%_\\]/g, (c) => "\\" + c)}%`;
    conds.push(or(ilike(prospects.company, q), ilike(prospects.city, q), ilike(prospects.industry, q), ilike(prospects.contactName, q)));
  }
  return db
    .select()
    .from(prospects)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(asc(prospects.priority), asc(prospects.distanceKm), asc(prospects.company));
}

export async function getProspect(id: string): Promise<ProspectDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [p] = await db.select().from(prospects).where(eq(prospects.id, id));
  if (!p) return null;
  const [ints, ts] = await Promise.all([
    db.select().from(interactions).where(eq(interactions.prospectId, id)).orderBy(desc(interactions.occurredAt)),
    db.select().from(tasks).where(eq(tasks.prospectId, id)).orderBy(...taskOrder),
  ]);
  return { ...p, interactions: ints, tasks: ts };
}

export async function listInbox(): Promise<InboxItem[]> {
  return db.select().from(inboxItems).where(inArray(inboxItems.status, ["new", "proposed"])).orderBy(desc(inboxItems.createdAt));
}

/** Una fila por etapa (incluye etapas vacías), en orden del pipeline. */
export async function getPipelineSummary(): Promise<PipelineRow[]> {
  const rows = await db
    .select({ stage: prospects.stage, n: count(), v: sql<number>`coalesce(sum(${prospects.estValue}), 0)::float8` })
    .from(prospects)
    .groupBy(prospects.stage);
  return PROSPECT_STAGES.map((stage) => {
    const r = rows.find((x) => x.stage === stage);
    return { stage, count: r?.n ?? 0, estValue: r?.v ?? 0 };
  });
}

