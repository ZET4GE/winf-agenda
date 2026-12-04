import { and, asc, eq } from "drizzle-orm";
import { db } from "./index";
import { goals, keyResults } from "./schema";
import type { KeyResult } from "./schema";
import { computePace, type Pace } from "./pace";
import { todayStr } from "@/lib/dates";

export type KrWithPace = KeyResult & Pace & { goalTitle: string };

export async function listKrsWithPace(opts: { onlyActiveGoals?: boolean; goalId?: string } = {}): Promise<KrWithPace[]> {
  const today = todayStr();
  const conds = [];
  if (opts.onlyActiveGoals) conds.push(eq(goals.status, "active"));
  if (opts.goalId) conds.push(eq(goals.id, opts.goalId));
  const rows = await db
    .select({ kr: keyResults, goal: goals })
    .from(keyResults)
    .innerJoin(goals, eq(goals.id, keyResults.goalId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(asc(goals.periodEnd), asc(keyResults.title));
  return rows.map(({ kr, goal }) => ({ ...kr, goalTitle: goal.title, ...computePace(kr, goal, today) }));
}

