import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "./index";
import { goals, inboxItems, interactions, keyResults, prospects, tasks } from "./schema";
import {
  detectDoingStale, detectInboxStale, detectKrBehind, detectOverdue, detectProspectNextAction,
  detectQuoteStale, detectUndatedOld, detectWaitingStale, getAlerts,
} from "./detectors";
import { getToday } from "./queries";
import { todayStr } from "@/lib/dates";
import { addDays, format, parseISO } from "date-fns";

const TAG = `__test_${Date.now()}`;
const ago = (days: number) => new Date(Date.now() - days * 86400_000);
const dayStr = (offset: number) => format(addDays(parseISO(todayStr()), offset), "yyyy-MM-dd");
const ids = (a: { entityId: string }[]) => a.map((x) => x.entityId);

const t: Record<string, string> = {};
const p: Record<string, string> = {};
let goalId = "", krBehindId = "", krOkId = "", inboxOld = "", inboxNew = "", inboxProcessed = "";

async function task(key: string, v: Partial<typeof tasks.$inferInsert>) {
  const [r] = await db.insert(tasks).values({ title: `${TAG} ${key}`, ...v }).returning({ id: tasks.id });
  t[key] = r.id;
}
async function prospect(key: string, v: Partial<typeof prospects.$inferInsert>) {
  const [r] = await db.insert(prospects).values({ company: `${TAG} ${key}`, city: TAG, ...v }).returning({ id: prospects.id });
  p[key] = r.id;
}

beforeAll(async () => {
  await task("doingOld", { status: "doing", lastActivityAt: ago(4) });
  await task("doingFresh", { status: "doing", lastActivityAt: ago(2) });
  await task("overdue", { status: "todo", dueDate: dayStr(-2) });
  await task("dueToday", { status: "todo", dueDate: dayStr(0) });
  await task("doneOverdue", { status: "done", dueDate: dayStr(-5) });
  await task("undatedOld", { status: "todo", createdAt: ago(15) });
  await task("undatedNew", { status: "todo", createdAt: ago(10) });
  await task("waitingOld", { status: "waiting", lastActivityAt: ago(6) });
  await task("waitingFresh", { status: "waiting", lastActivityAt: ago(4) });

  await prospect("contactedNoAction", { stage: "contacted" });
  await prospect("identifiedNoAction", { stage: "identified" });
  await prospect("visitedOverdue", { stage: "visited", nextAction: "Llamar", nextActionAt: ago(3) });
  await prospect("visitedOk", { stage: "visited", nextAction: "Llamar", nextActionAt: new Date(Date.now() + 3 * 86400_000) });
  await prospect("lostNoAction", { stage: "lost" });
  await prospect("quoteStale", { stage: "quote_sent", nextAction: "Seguir", nextActionAt: new Date(Date.now() + 86400_000), lastContactAt: ago(8) });
  await prospect("quoteFresh", { stage: "quote_sent", nextAction: "Seguir", nextActionAt: new Date(Date.now() + 86400_000), lastContactAt: ago(3) });

  // Objetivo de 100 días que empezó hace 50: esperado 50%
  const [g] = await db.insert(goals).values({ title: `${TAG} goal`, periodStart: dayStr(-50), periodEnd: dayStr(50) }).returning({ id: goals.id });
  goalId = g.id;
  const [k1] = await db.insert(keyResults).values({ goalId, title: `${TAG} behind`, targetValue: 100, currentValue: 30 }).returning({ id: keyResults.id });
  const [k2] = await db.insert(keyResults).values({ goalId, title: `${TAG} ok`, targetValue: 100, currentValue: 45 }).returning({ id: keyResults.id });
  krBehindId = k1.id; krOkId = k2.id;

  const [i1] = await db.insert(inboxItems).values({ rawText: `${TAG} old`, createdAt: ago(2) }).returning({ id: inboxItems.id });
  const [i2] = await db.insert(inboxItems).values({ rawText: `${TAG} new` }).returning({ id: inboxItems.id });
  const [i3] = await db.insert(inboxItems).values({ rawText: `${TAG} done`, status: "done", createdAt: ago(5) }).returning({ id: inboxItems.id });
  inboxOld = i1.id; inboxNew = i2.id; inboxProcessed = i3.id;
});

afterAll(async () => {
  await db.delete(tasks).where(inArray(tasks.id, Object.values(t)));
  await db.delete(prospects).where(inArray(prospects.id, Object.values(p))); // cascade a interactions
  await db.delete(goals).where(eq(goals.id, goalId)); // cascade a key_results
  await db.delete(inboxItems).where(inArray(inboxItems.id, [inboxOld, inboxNew, inboxProcessed]));
});

describe("detectores", () => {
  it("tarea doing sin actividad > 3 días", async () => {
    const r = ids(await detectDoingStale());
    expect(r).toContain(t.doingOld);
    expect(r).not.toContain(t.doingFresh);
  });
  it("tarea todo vencida", async () => {
    const r = ids(await detectOverdue());
    expect(r).toContain(t.overdue);
    expect(r).not.toContain(t.dueToday);
    expect(r).not.toContain(t.doneOverdue);
  });
  it("tarea todo sin fecha > 14 días", async () => {
    const r = ids(await detectUndatedOld());
    expect(r).toContain(t.undatedOld);
    expect(r).not.toContain(t.undatedNew);
  });
  it("tarea waiting > 5 días", async () => {
    const r = ids(await detectWaitingStale());
    expect(r).toContain(t.waitingOld);
    expect(r).not.toContain(t.waitingFresh);
  });
  it("prospecto activo sin próxima acción o vencida", async () => {
    const all = await detectProspectNextAction();
    const r = ids(all);
    expect(r).toContain(p.contactedNoAction);
    expect(r).toContain(p.visitedOverdue);
    expect(r).not.toContain(p.identifiedNoAction);
    expect(r).not.toContain(p.visitedOk);
    expect(r).not.toContain(p.lostNoAction);
    expect(all.find((a) => a.entityId === p.contactedNoAction)?.kind).toBe("prospect_no_next_action");
    expect(all.find((a) => a.entityId === p.visitedOverdue)?.kind).toBe("prospect_next_action_overdue");
  });
  it("quote_sent sin contacto > 7 días", async () => {
    const r = ids(await detectQuoteStale());
    expect(r).toContain(p.quoteStale);
    expect(r).not.toContain(p.quoteFresh);
  });
  it("KR atrasado", async () => {
    const r = ids(await detectKrBehind());
    expect(r).toContain(krBehindId); // 30% vs 50% esperado
    expect(r).not.toContain(krOkId); // 45% vs 50%: dentro de la tolerancia de 10 pts
  });
  it("inbox sin procesar > 24 h", async () => {
    const r = ids(await detectInboxStale());
    expect(r).toContain(inboxOld);
    expect(r).not.toContain(inboxNew);
    expect(r).not.toContain(inboxProcessed);
  });
  it("getAlerts junta todo", async () => {
    const r = ids(await getAlerts());
    for (const id of [t.doingOld, t.overdue, p.quoteStale, krBehindId, inboxOld]) expect(r).toContain(id);
  });
});

describe("triggers y lecturas", () => {
  it("insertar interaction actualiza prospects.last_contact_at", async () => {
    const when = ago(1);
    await db.insert(interactions).values({ prospectId: p.identifiedNoAction, kind: "call", summary: "x", occurredAt: when });
    const [row] = await db.select().from(prospects).where(eq(prospects.id, p.identifiedNoAction));
    expect(row.lastContactAt?.getTime()).toBe(when.getTime());
  });
  it("update de tarea refresca last_activity_at", async () => {
    await db.update(tasks).set({ notes: "tocada" }).where(eq(tasks.id, t.doingOld));
    const [row] = await db.select().from(tasks).where(eq(tasks.id, t.doingOld));
    expect(Date.now() - row.lastActivityAt.getTime()).toBeLessThan(60_000);
    expect(ids(await detectDoingStale())).not.toContain(t.doingOld);
  });
  it("getToday clasifica vencidas y de hoy", async () => {
    const today = await getToday();
    expect(today.date).toBe(todayStr());
    expect(today.overdue.map((x) => x.id)).toContain(t.overdue);
    expect(today.dueToday.map((x) => x.id)).toContain(t.dueToday);
    expect(today.overdue.map((x) => x.id)).not.toContain(t.doneOverdue);
    expect(today.prospectsDue.map((x) => x.id)).toContain(p.visitedOverdue);
    expect(today.krs.find((k) => k.id === krBehindId)?.behind).toBe(true);
  });
});
