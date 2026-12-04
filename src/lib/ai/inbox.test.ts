import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { inboxItems, prospects, tasks } from "@/db/schema";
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
