import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { inboxItems, prospects, reminders, tasks } from "@/db/schema";
import { todayStr } from "@/lib/dates";
import { applyInboxProposal, triageInbox } from "./inbox";
import { _testing } from "./cerebro";

const RAW = "mandar un mensaje a Adrian Lorenzana ( Lotería) Ansenuza Hotel Casino Spa contacto: +54 9 3517 02-9561";
const AI = { actions: [
  { kind: "prospect", title: "Ansenuza Hotel Casino Spa", prospectCompany: "Ansenuza Hotel Casino Spa", contactName: "Adrian Lorenzana", phone: "+54 9 3517 02-9561", industry: "Hotel / Casino", summary: "Contacto de Lotería" },
  { kind: "task", title: "Mandar mensaje a Adrian Lorenzana", prospectCompany: "Ansenuza Hotel Casino Spa" },
] };

const clean = async () => {
  await db.delete(tasks).where(ilike(tasks.title, "%Adrian Lorenzana%"));
  await db.delete(prospects).where(ilike(prospects.company, "%Ansenuza%"));
  await db.delete(inboxItems).where(eq(inboxItems.rawText, RAW));
};
beforeEach(clean);
afterAll(async () => { await clean(); _testing.setProvider(undefined); _testing.setRunLogger(undefined); });

async function propose(ai: unknown) {
  _testing.setRunLogger(async () => {});
  _testing.setProvider(async () => ({ text: JSON.stringify(ai) }));
  process.env.ANTHROPIC_API_KEY ||= "test";
  const [row] = await db.insert(inboxItems).values({ source: "telegram", rawText: RAW }).returning();
  expect(await triageInbox(row.id)).not.toBeNull();
  return row.id;
}

describe("applyInboxProposal (multi-acción)", () => {
  it("crea prospecto con contacto + tarea vinculada para hoy", async () => {
    const id = await propose(AI);
    const r = await applyInboxProposal(id, "confirm");
    expect(r).toEqual({ ok: true, message: "Prospecto: Ansenuza Hotel Casino Spa (Adrian Lorenzana, +5493517029561) · Tarea: Mandar mensaje a Adrian Lorenzana, hoy" });
    const [pr] = await db.select().from(prospects).where(ilike(prospects.company, "%Ansenuza%"));
    expect(pr).toMatchObject({ contactName: "Adrian Lorenzana", phone: "+5493517029561", industry: "Hotel / Casino" });
    expect(pr.nextAction).toBe("Mandar mensaje a Adrian Lorenzana");
    const [t] = await db.select().from(tasks).where(ilike(tasks.title, "%Adrian Lorenzana%"));
    expect(t).toMatchObject({ prospectId: pr.id, dueDate: todayStr() });
  });

  it("si la empresa existe, no la duplica y completa contacto y teléfono", async () => {
    await db.insert(prospects).values({ company: "Ansenuza Hotel Casino Spa", city: "Miramar" });
    const id = await propose(AI);
    await applyInboxProposal(id, "confirm");
    const rows = await db.select().from(prospects).where(ilike(prospects.company, "%Ansenuza%"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ contactName: "Adrian Lorenzana", phone: "+5493517029561", city: "Miramar" });
    const [t] = await db.select().from(tasks).where(ilike(tasks.title, "%Adrian Lorenzana%"));
    expect(t.prospectId).toBe(rows[0].id);
  });

  it("tarea con fecha actualiza next_action del prospecto; formato viejo sigue andando", async () => {
    const dated = { actions: [AI.actions[0], { ...AI.actions[1], dueDate: "2026-12-10" }] };
    await applyInboxProposal(await propose(dated), "confirm");
    const [pr] = await db.select().from(prospects).where(ilike(prospects.company, "%Ansenuza%"));
    expect(pr.nextActionAt?.toISOString()).toBe("2026-12-10T12:00:00.000Z");
    await clean();
    const id = await propose({ kind: "task", title: "Mandar mensaje a Adrian Lorenzana" });
    // reemplazar por el formato viejo guardado en DB
    await db.update(inboxItems).set({ aiProposal: { kind: "task", title: "Mandar mensaje a Adrian Lorenzana" } }).where(eq(inboxItems.id, id));
    expect((await applyInboxProposal(id, "confirm")).ok).toBe(true);
    const [t] = await db.select().from(tasks).where(ilike(tasks.title, "%Adrian Lorenzana%"));
    expect(t.dueDate).toBe(todayStr());
  });
});

describe("tarea con hora", () => {
  const RAW2 = "agendar para mañana 8 am hablarle a fernando para sacar fotos para vender en marketplase";
  const T = "Hablar con Fernando para sacar fotos para vender en Marketplace";
  const cleanT = async () => {
    await db.delete(tasks).where(ilike(tasks.title, "%sacar fotos%"));
    await db.delete(inboxItems).where(eq(inboxItems.rawText, RAW2));
  };
  const run = async (action: Record<string, unknown>) => {
    await cleanT();
    _testing.setRunLogger(async () => {});
    _testing.setProvider(async () => ({ text: JSON.stringify({ actions: [action] }) }));
    process.env.ANTHROPIC_API_KEY ||= "test";
    const [row] = await db.insert(inboxItems).values({ source: "telegram", rawText: RAW2 }).returning();
    expect(await triageInbox(row.id)).not.toBeNull();
    const r = await applyInboxProposal(row.id, "confirm");
    const [t] = await db.select().from(tasks).where(ilike(tasks.title, "%sacar fotos%"));
    const rem = await db.select().from(reminders).where(eq(reminders.taskId, t.id));
    return { r, t, rem };
  };
  afterAll(cleanT);

  it("08:00 ART = 11:00 UTC, due_date, recordatorio 15 min antes y mensaje", async () => {
    const { r, t, rem } = await run({ kind: "task", title: T, time: "08:00", dueDate: "2099-12-05" });
    expect(t.title).toBe(T);
    expect(t.dueDate).toBe("2099-12-05");
    expect(t.scheduledStart?.toISOString()).toBe("2099-12-05T11:00:00.000Z");
    expect(t.scheduledEnd?.toISOString()).toBe("2099-12-05T11:30:00.000Z");
    expect(rem).toHaveLength(1);
    expect(rem[0].remindAt.toISOString()).toBe("2099-12-05T10:45:00.000Z");
    expect(rem[0].status).toBe("pending");
    expect(r.ok && r.message).toMatch(/^Tarea: Hablar con Fernando .* Marketplace · \S+ 05\/12 08:00 · recordatorio 07:45/);
  });

  it("tarea con hora vinculada a prospecto: next_action_at = scheduled_start (no 09:00)", async () => {
    const [pr] = await db.insert(prospects).values({ company: "Corralón Zzcorralon SRL", city: "zz-test" }).returning({ id: prospects.id });
    try {
      await run({ kind: "task", title: T, time: "10:00", dueDate: "2099-12-05", prospectCompany: "Corralón Zzcorralon SRL" });
      const [p] = await db.select().from(prospects).where(eq(prospects.id, pr.id));
      expect(p.nextActionAt?.toISOString()).toBe("2099-12-05T13:00:00.000Z");
    } finally { await cleanT(); await db.delete(prospects).where(eq(prospects.id, pr.id)); }
  });

  it("sin hora: sin scheduled_start ni recordatorio", async () => {
    const { r, t, rem } = await run({ kind: "task", title: T, dueDate: "2099-12-05" });
    expect(t.scheduledStart).toBeNull();
    expect(t.scheduledEnd).toBeNull();
    expect(rem).toHaveLength(0);
    expect(r.ok && r.message).toBe(`Tarea: ${T}, 05/12/2099`);
  });
});
