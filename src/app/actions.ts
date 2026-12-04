"use server";
// Todas las escrituras. Validación Zod en servidor. Devuelven { ok, id? } | { ok:false, error } (no lanzan por input inválido).
import { z } from "zod";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { requireSession } from "@/lib/auth";
import { wipeGoogleData } from "@/lib/google/sync";
import { resetTokenCache } from "@/lib/google/api";
import { applyInboxProposal, triageInbox } from "@/lib/ai/inbox";
import { goals, inboxItems, interactions, keyResults, krCheckins, prospects, reminders, tasks, AREAS, HORIZONS, PROSPECT_STAGES, TASK_STATUSES } from "@/db/schema";

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

const uuid = z.string().uuid();
const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const optStr = (max = 2000) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable().optional());
const dateStr = z.preprocess(emptyToNull, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (yyyy-MM-dd)").nullable().optional());
// Acepta ISO completo o yyyy-MM-dd (se toma 09:00 hora Argentina, UTC-3 sin DST)
const dateTime = z.preprocess(
  emptyToNull,
  z.string().refine((s) => !Number.isNaN(Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T09:00:00-03:00` : s)), "Fecha/hora inválida")
    .transform((s) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T09:00:00-03:00` : s))
    .nullable().optional(),
);
const num = z.preprocess((v) => (v === "" || v == null ? undefined : typeof v === "string" ? Number(v.replace(",", ".")) : v), z.number().finite());
const optNum = z.preprocess((v) => (v === "" || v == null ? null : typeof v === "string" ? Number(v.replace(",", ".")) : v), z.number().finite().nullable().optional());
const optId = z.preprocess(emptyToNull, uuid.nullable().optional());

const taskBase = z.object({
  title: z.string().trim().min(1, "Falta el título").max(300),
  notes: optStr(10000),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.coerce.number().int().min(1).max(3).optional(),
  area: z.enum(AREAS).optional(),
  dueDate: dateStr,
  scheduledStart: dateTime,
  scheduledEnd: dateTime,
  estimateMin: z.preprocess((v) => (v === "" ? null : v), z.coerce.number().int().min(0).max(100000).nullable().optional()),
  goalId: optId,
  keyResultId: optId,
  prospectId: optId,
  snoozedUntil: dateTime,
});
const taskCreate = taskBase;
const taskPatch = taskBase.partial();

const goalBase = z.object({
  title: z.string().trim().min(1, "Falta el título").max(300),
  why: optStr(5000),
  area: z.enum(AREAS).optional(),
  horizon: z.enum(HORIZONS).optional(),
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["active", "done", "dropped"]).optional(),
});
const goalCreate = goalBase.refine((g) => g.periodEnd >= g.periodStart, { message: "El fin debe ser posterior al inicio", path: ["periodEnd"] });
const goalPatch = goalBase.partial();

const krCreate = z.object({
  title: z.string().trim().min(1, "Falta el título").max(300),
  unit: z.string().trim().max(40).optional(),
  kind: z.enum(["actividad", "resultado"]).optional(),
  startValue: num.optional(),
  targetValue: num,
  dueDate: dateStr,
});

const prospectBase = z.object({
  company: z.string().trim().min(1, "Falta la empresa").max(200),
  industry: optStr(200), contactName: optStr(200), phone: optStr(60), email: optStr(200),
  website: optStr(300), social: optStr(500), address: optStr(300), city: optStr(120),
  distanceKm: optNum, priority: z.enum(["A", "B", "C"]).optional(),
  source: optStr(200), need: optStr(3000), evidence: optStr(5000), offer: optStr(3000), sourceUrl: optStr(500),
  estValue: optNum, currency: z.enum(["ARS", "USD"]).optional(),
  nextAction: optStr(500), nextActionAt: dateTime, lostReason: optStr(1000),
});
const prospectPatch = prospectBase.partial();

const interactionInput = z.object({
  kind: z.enum(["call", "whatsapp", "visit", "email", "note"]),
  summary: z.string().trim().min(1, "Falta el resumen").max(5000),
  outcome: optStr(2000),
});

// ---------- helpers ----------
function fail(e: unknown): ActionResult {
  if (e instanceof z.ZodError) return { ok: false, error: e.issues.map((i) => i.message).join("; ") };
  console.error("[actions]", e instanceof Error ? e.message : e);
  return { ok: false, error: "No se pudo guardar. Probá de nuevo." };
}
async function run(fn: () => Promise<string | void>): Promise<ActionResult> {
  try {
    const id = await fn();
    revalidatePath("/", "layout");
    return id ? { ok: true, id } : { ok: true };
  } catch (e) {
    return fail(e);
  }
}
/** Quita claves undefined (para no pisar columnas en un patch) */
const clean = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

// ---------- inbox ----------
export async function quickCapture(text: string): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const rawText = z.string().trim().min(1, "Escribí algo").max(5000).parse(text);
    const [r] = await db.insert(inboxItems).values({ source: "web", rawText }).returning({ id: inboxItems.id });
    // Triage con IA en segundo plano: no bloquea la captura (sin proveedor configurado no hace nada)
    void triageInbox(r.id).then(() => revalidatePath("/inbox")).catch(() => {});
    return r.id;
  });
}

/** Acepta la propuesta de la IA: crea la tarea/prospecto/interacción y cierra el ítem. */
export async function acceptInboxProposal(inboxId: string): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const id = uuid.parse(inboxId);
    const r = await applyInboxProposal(id, "confirm");
    if (!r.ok) throw new z.ZodError([{ code: "custom", path: [], message: r.error }]);
  });
}

export async function convertInboxToTask(inboxId: string, input: z.input<typeof taskCreate>): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const id = uuid.parse(inboxId);
    const data = taskCreate.parse(input);
    return db.transaction(async (tx) => {
      const [t] = await tx.insert(tasks).values(clean(data) as typeof tasks.$inferInsert).returning({ id: tasks.id });
      await tx.update(inboxItems).set({ status: "done", processedAt: new Date() }).where(eq(inboxItems.id, id));
      return t.id;
    });
  });
}

export async function discardInbox(inboxId: string): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const id = uuid.parse(inboxId);
    await db.update(inboxItems).set({ status: "discarded", processedAt: new Date() }).where(eq(inboxItems.id, id));
  });
}

// ---------- tareas ----------
export async function createTask(input: z.input<typeof taskCreate>): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const data = taskCreate.parse(input);
    const completedAt = data.status === "done" ? new Date() : undefined;
    const [r] = await db.insert(tasks).values({ ...clean(data), completedAt } as typeof tasks.$inferInsert).returning({ id: tasks.id });
    return r.id;
  });
}

export async function updateTask(id: string, patch: z.input<typeof taskPatch>): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const taskId = uuid.parse(id);
    const data = clean(taskPatch.parse(patch));
    const extra = data.status ? { completedAt: data.status === "done" ? new Date() : null } : {};
    await db.update(tasks).set({ ...data, ...extra } as Partial<typeof tasks.$inferInsert>).where(eq(tasks.id, taskId));
  });
}

export async function setTaskStatus(id: string, status: (typeof TASK_STATUSES)[number]): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const taskId = uuid.parse(id);
    const st = z.enum(TASK_STATUSES).parse(status);
    await db.update(tasks).set({ status: st, completedAt: st === "done" ? new Date() : null }).where(eq(tasks.id, taskId));
  });
}

export async function deleteTask(id: string): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    await db.delete(tasks).where(eq(tasks.id, uuid.parse(id)));
  });
}

// ---------- objetivos ----------
export async function createGoal(input: z.input<typeof goalCreate>): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const data = goalCreate.parse(input);
    const [r] = await db.insert(goals).values(clean(data) as typeof goals.$inferInsert).returning({ id: goals.id });
    return r.id;
  });
}

export async function updateGoal(id: string, patch: z.input<typeof goalPatch>): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const data = clean(goalPatch.parse(patch));
    await db.update(goals).set(data as Partial<typeof goals.$inferInsert>).where(eq(goals.id, uuid.parse(id)));
  });
}

export async function createKeyResult(goalId: string, input: z.input<typeof krCreate>): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const gid = uuid.parse(goalId);
    const data = krCreate.parse(input);
    const start = data.startValue ?? 0;
    const [r] = await db
      .insert(keyResults)
      .values({ ...(clean(data) as object), goalId: gid, startValue: start, currentValue: start } as typeof keyResults.$inferInsert)
      .returning({ id: keyResults.id });
    return r.id;
  });
}

export async function checkinKeyResult(krId: string, value: number, note?: string): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const id = uuid.parse(krId);
    const v = z.number().finite().parse(value);
    const n = optStr(1000).parse(note) ?? null;
    await db.transaction(async (tx) => {
      await tx.insert(krCheckins).values({ keyResultId: id, value: v, note: n });
      await tx.update(keyResults).set({ currentValue: v, updatedAt: new Date() }).where(eq(keyResults.id, id));
    });
    return id;
  });
}

// ---------- prospectos ----------
export async function createProspect(input: z.input<typeof prospectBase>): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const data = prospectBase.parse(input);
    const [r] = await db.insert(prospects).values(clean(data) as typeof prospects.$inferInsert).returning({ id: prospects.id });
    return r.id;
  });
}

export async function updateProspect(id: string, patch: z.input<typeof prospectPatch>): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const data = clean(prospectPatch.parse(patch));
    await db.update(prospects).set({ ...data, updatedAt: new Date() } as Partial<typeof prospects.$inferInsert>).where(eq(prospects.id, uuid.parse(id)));
  });
}

/** La próxima acción (texto y fecha) es obligatoria salvo al pasar a won/lost. */
export async function moveProspectStage(
  id: string,
  stage: (typeof PROSPECT_STAGES)[number],
  nextAction?: string | null,
  nextActionAt?: string | Date | null,
): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const pid = uuid.parse(id);
    const st = z.enum(PROSPECT_STAGES).parse(stage);
    if (st === "won" || st === "lost") {
      await db.update(prospects).set({ stage: st, nextAction: null, nextActionAt: null, updatedAt: new Date() }).where(eq(prospects.id, pid));
      return;
    }
    const action = z.string({ error: "Falta la próxima acción" }).trim().min(1, "Falta la próxima acción").max(500).parse(nextAction);
    const at = dateTime.refine((d) => d instanceof Date, "Falta la fecha de la próxima acción").parse(
      nextActionAt instanceof Date ? nextActionAt.toISOString() : nextActionAt,
    ) as Date;
    await db.update(prospects).set({ stage: st, nextAction: action, nextActionAt: at, updatedAt: new Date() }).where(eq(prospects.id, pid));
  });
}

/** El trigger SQL actualiza prospects.last_contact_at. */
export async function logInteraction(prospectId: string, input: z.input<typeof interactionInput>): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const pid = uuid.parse(prospectId);
    const data = interactionInput.parse(input);
    const [r] = await db.insert(interactions).values({ ...data, prospectId: pid }).returning({ id: interactions.id });
    return r.id;
  });
}


// ---------- recordatorios (los envía el worker de Telegram) ----------
const reminderInput = z.object({
  target: z.union([z.object({ taskId: uuid }), z.object({ prospectId: uuid })]),
  remindAt: z.preprocess((v) => (v instanceof Date ? v.toISOString() : v), z.string().refine((s) => !Number.isNaN(Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T09:00:00-03:00` : s)), "Fecha/hora inválida")
    .transform((s) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T09:00:00-03:00` : s))),
  message: z.string().trim().min(1, "Falta el mensaje").max(500),
});

export async function createReminder(
  target: { taskId: string } | { prospectId: string },
  remindAt: string | Date,
  message: string,
): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    const d = reminderInput.parse({ target, remindAt, message });
    const [r] = await db.insert(reminders).values({
      taskId: "taskId" in d.target ? d.target.taskId : null,
      prospectId: "prospectId" in d.target ? d.target.prospectId : null,
      remindAt: d.remindAt,
      message: d.message,
      channel: "telegram",
    }).returning({ id: reminders.id });
    return r.id;
  });
}

// ---------- Google Calendar ----------
/** Desconectar: borra el refresh token cifrado y lo sincronizado. Los eventos en Google no se tocan. */
export async function disconnectGoogle(): Promise<ActionResult> {
  await requireSession();
  return run(async () => {
    await wipeGoogleData();
    resetTokenCache();
  });
}
