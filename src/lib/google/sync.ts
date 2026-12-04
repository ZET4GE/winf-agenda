// Sync Google Calendar <-> app. Corre en el worker cada 5 min. Idempotente: se puede repetir sin efectos dobles.
//  - Google -> app: calendario `primary` (solo lectura) hacia calendar_events, incremental con syncToken (410 => sync completa).
//  - App -> Google: calendario "WINF Agenda" (se crea si no existe) refleja tareas agendadas y próximas acciones de prospectos.
//  - Google -> app sobre "WINF Agenda": si movés el evento en Google, se actualizan las fechas; gana el `updated` más reciente.
import { and, eq, inArray, isNotNull, notInArray, sql } from "drizzle-orm";
import { addDays, subDays } from "date-fns";
import { db } from "@/db";
import { calendarEvents, gcalSyncState, oauthTokens, prospects, tasks } from "@/db/schema";
import { TZ } from "@/lib/dates";
import {
  createCalendar, deleteEvent, GoogleApiError, GoogleAuthError, getAccessToken, insertEvent, listCalendars, listEvents, updateEvent,
  type GEvent,
} from "./api";
import {
  differs, linkOf, parseEventId, parseGTime, prospectToEvent, resolveConflict, taskToEvent, WINF_CALENDAR_NAME,
  type DesiredEvent,
} from "./map";

export const PRIMARY = "primary";
/** Fila meta: guarda en `sync_token` el id del calendario "WINF Agenda". */
export const META_WINF = "__winf_calendar__";
const PAGE = 250;

type Row = typeof calendarEvents.$inferSelect;
export type SyncResult = { skipped?: boolean; changes: number; error?: string };

// ---------- estado ----------
async function getState(id: string) {
  const [r] = await db.select().from(gcalSyncState).where(eq(gcalSyncState.gcalCalendarId, id));
  return r ?? null;
}
async function setState(id: string, v: { syncToken?: string | null; lastSyncedAt?: Date; lastError?: string | null }) {
  await db.insert(gcalSyncState).values({ gcalCalendarId: id, ...v })
    .onConflictDoUpdate({ target: gcalSyncState.gcalCalendarId, set: v });
}

/** ¿Hay token guardado pero todavía no se intentó ninguna sync? (recién conectado) */
export async function googleNeedsFirstSync(): Promise<boolean> {
  const [t] = await db.select({ p: oauthTokens.provider }).from(oauthTokens).where(eq(oauthTokens.provider, "google"));
  return Boolean(t) && !(await getState(PRIMARY));
}

/** ¿Hay tareas agendadas abiertas que todavía no tienen evento sincronizado? (dispara un sync al minuto) */
export async function googleHasUnsyncedTasks(): Promise<boolean> {
  const [t] = await db.select({ p: oauthTokens.provider }).from(oauthTokens).where(eq(oauthTokens.provider, "google"));
  if (!t) return false;
  const rows = await db.select({ id: tasks.id }).from(tasks)
    .where(and(isNotNull(tasks.scheduledStart), inArray(tasks.status, ["todo", "doing", "waiting"]),
      sql`not exists (select 1 from ${calendarEvents} where ${calendarEvents.taskId} = ${tasks.id})`)).limit(1);
  return rows.length > 0;
}

// ---------- descarga incremental ----------
async function fetchChanges(token: string, cal: string, syncToken: string | null): Promise<{ events: GEvent[]; nextSyncToken: string | null; full: boolean }> {
  async function pass(st: string | null) {
    const events: GEvent[] = [];
    let pageToken: string | undefined, next: string | null = null;
    const base = st
      ? { syncToken: st, singleEvents: true, maxResults: PAGE }
      : { timeMin: subDays(new Date(), 30).toISOString(), timeMax: addDays(new Date(), 365).toISOString(), singleEvents: true, maxResults: PAGE };
    do {
      const page = await listEvents(token, cal, { ...base, pageToken });
      events.push(...(page.items ?? []));
      pageToken = page.nextPageToken;
      if (page.nextSyncToken) next = page.nextSyncToken;
    } while (pageToken);
    return { events, nextSyncToken: next };
  }
  if (syncToken) {
    try { return { ...(await pass(syncToken)), full: false }; }
    catch (e) { if (!(e instanceof GoogleApiError && e.status === 410)) throw e; }
  }
  return { ...(await pass(null)), full: true };
}

function rowValues(cal: string, ev: GEvent, extra: Partial<Row> = {}) {
  const s = parseGTime(ev.start), e = parseGTime(ev.end);
  return {
    gcalCalendarId: cal, gcalEventId: ev.id, etag: ev.etag ?? null, title: ev.summary ?? null,
    startAt: s.at, endAt: e.at, allDay: s.allDay, status: ev.status ?? "confirmed",
    updatedAt: ev.updated ? new Date(ev.updated) : new Date(), ...extra,
  };
}
async function upsertRow(v: ReturnType<typeof rowValues> & { taskId?: string | null }) {
  const set: Partial<typeof calendarEvents.$inferInsert> = { ...v };
  delete set.gcalCalendarId; delete set.gcalEventId;
  await db.insert(calendarEvents).values(v).onConflictDoUpdate({ target: [calendarEvents.gcalCalendarId, calendarEvents.gcalEventId], set });
}

// ---------- calendario primary (lectura) ----------
async function pullPrimary(token: string): Promise<number> {
  const st = await getState(PRIMARY);
  const { events, nextSyncToken, full } = await fetchChanges(token, PRIMARY, st?.syncToken ?? null);
  let changes = 0;
  const seen: string[] = [];
  for (const ev of events) {
    if (ev.status === "cancelled") {
      await db.delete(calendarEvents).where(and(eq(calendarEvents.gcalCalendarId, PRIMARY), eq(calendarEvents.gcalEventId, ev.id)));
      changes++; continue;
    }
    if (ev.eventType === "workingLocation") continue;
    seen.push(ev.id);
    await upsertRow(rowValues(PRIMARY, ev));
    changes++;
  }
  if (full) {
    // Sync completa: lo que ya no vino, no existe más en Google
    const where = seen.length ? and(eq(calendarEvents.gcalCalendarId, PRIMARY), notInArray(calendarEvents.gcalEventId, seen)) : eq(calendarEvents.gcalCalendarId, PRIMARY);
    await db.delete(calendarEvents).where(where);
  }
  await setState(PRIMARY, { syncToken: nextSyncToken });
  return changes;
}

// ---------- calendario "WINF Agenda" ----------
async function ensureWinfCalendar(token: string): Promise<string> {
  const meta = await getState(META_WINF);
  if (meta?.syncToken) return meta.syncToken;
  const list = await listCalendars(token);
  const found = list.items?.find((c) => c.summary === WINF_CALENDAR_NAME && c.accessRole === "owner");
  const id = found?.id ?? (await createCalendar(token, WINF_CALENDAR_NAME, TZ)).id;
  await setState(META_WINF, { syncToken: id });
  return id;
}

async function resetWinfCalendar(cal: string) {
  await db.delete(calendarEvents).where(eq(calendarEvents.gcalCalendarId, cal));
  await db.delete(gcalSyncState).where(inArray(gcalSyncState.gcalCalendarId, [cal, META_WINF]));
}

async function loadDesired(kind: "task" | "prospect", id: string): Promise<DesiredEvent | null> {
  if (kind === "task") {
    const [t] = await db.select().from(tasks).where(eq(tasks.id, id));
    return t ? taskToEvent(t, TZ) : null;
  }
  const [p] = await db.select().from(prospects).where(eq(prospects.id, id));
  return p ? prospectToEvent(p, TZ) : null;
}

/** Procesa un evento de "WINF Agenda" que cambió en Google. Devuelve true si tocó datos de la app. */
async function applyWinfEvent(cal: string, ev: GEvent): Promise<boolean> {
  const link = linkOf(ev);
  const [row] = await db.select().from(calendarEvents).where(and(eq(calendarEvents.gcalCalendarId, cal), eq(calendarEvents.gcalEventId, ev.id)));

  if (ev.status === "cancelled") {
    // Borrado en Google: se recuerda (si la app no cambió, no se recrea). Si no lo conocíamos, es eco de nuestro propio delete.
    if (row) await db.update(calendarEvents).set({ status: "cancelled", etag: ev.etag ?? null }).where(eq(calendarEvents.id, row.id));
    return false;
  }
  if (row && row.status !== "cancelled" && row.etag && row.etag === ev.etag) return false; // eco de nuestro propio cambio

  const g = rowValues(cal, ev);
  let appTouched = false;
  const desired = link ? await loadDesired(link.kind, link.refId) : null;
  if (desired && g.startAt && !g.allDay && g.endAt) {
    const datesDiffer = desired.start.getTime() !== g.startAt.getTime() || desired.end.getTime() !== g.endAt.getTime();
    if (datesDiffer) {
      const appChanged = row ? differs(desired, row) : true;
      const winner = appChanged ? resolveConflict(desired.updatedAt, g.updatedAt) : "google";
      if (winner === "google") {
        if (desired.kind === "task") await db.update(tasks).set({ scheduledStart: g.startAt, scheduledEnd: g.endAt }).where(eq(tasks.id, desired.refId));
        else await db.update(prospects).set({ nextActionAt: g.startAt, updatedAt: new Date() }).where(eq(prospects.id, desired.refId));
        appTouched = true;
      }
    }
  }
  await upsertRow({ ...g, taskId: link?.kind === "task" ? await existingTaskId(link.refId) : null });
  return appTouched;
}

async function existingTaskId(id: string) {
  const [t] = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.id, id));
  return t?.id ?? null;
}

async function pullWinf(token: string, cal: string): Promise<number> {
  const st = await getState(cal);
  const { events, nextSyncToken, full } = await fetchChanges(token, cal, st?.syncToken ?? null);
  let changes = 0;
  const seen = new Set<string>();
  for (const ev of events) {
    seen.add(ev.id);
    if (await applyWinfEvent(cal, ev)) changes++;
  }
  if (full) {
    // Sync completa: vínculos que ya no existen en Google quedan como borrados por el usuario
    const rows = await db.select().from(calendarEvents).where(eq(calendarEvents.gcalCalendarId, cal));
    for (const r of rows) {
      if (seen.has(r.gcalEventId)) continue;
      if (parseEventId(r.gcalEventId)) await db.update(calendarEvents).set({ status: "cancelled" }).where(eq(calendarEvents.id, r.id));
      else await db.delete(calendarEvents).where(eq(calendarEvents.id, r.id));
    }
  }
  await setState(cal, { syncToken: nextSyncToken });
  return changes;
}

async function pushOne(token: string, cal: string, d: DesiredEvent, existed: boolean) {
  let ev: GEvent;
  const create = async () => {
    try { return await insertEvent(token, cal, d.body); }
    catch (e) { if (e instanceof GoogleApiError && e.status === 409) return updateEvent(token, cal, d.eventId, d.body); throw e; }
  };
  if (existed) {
    try { ev = await updateEvent(token, cal, d.eventId, d.body); }
    catch (e) { if (e instanceof GoogleApiError && (e.status === 404 || e.status === 410)) ev = await create(); else throw e; }
  } else ev = await create();
  await upsertRow({
    ...rowValues(cal, ev),
    title: d.title, startAt: d.start, endAt: d.end, allDay: false, status: "confirmed",
    taskId: d.kind === "task" ? d.refId : null,
  });
}

async function pushWinf(token: string, cal: string): Promise<{ changes: number; errors: string[] }> {
  const [taskRows, prospectRows, rows] = await Promise.all([
    db.select().from(tasks).where(and(isNotNull(tasks.scheduledStart), inArray(tasks.status, ["todo", "doing", "waiting"]))),
    db.select().from(prospects).where(and(isNotNull(prospects.nextActionAt), notInArray(prospects.stage, ["won", "lost"]))),
    db.select().from(calendarEvents).where(eq(calendarEvents.gcalCalendarId, cal)),
  ]);
  // Un prospecto con tarea abierta agendada ya está representado por la tarea: no se duplica su evento
  const withTask = new Set(taskRows.map((t) => t.prospectId).filter((x): x is string => Boolean(x)));
  const desired = [...taskRows.map((t) => taskToEvent(t, TZ)), ...prospectRows.filter((p) => !withTask.has(p.id)).map((p) => prospectToEvent(p, TZ))].filter((d): d is DesiredEvent => d !== null);
  const rowById = new Map(rows.map((r) => [r.gcalEventId, r]));
  const want = new Set(desired.map((d) => d.eventId));
  let changes = 0;
  const errors: string[] = [];
  const guard = async (what: string, fn: () => Promise<void>) => {
    try { await fn(); changes++; }
    catch (e) { if (e instanceof GoogleAuthError) throw e; errors.push(`${what}: ${e instanceof Error ? e.message : e}`); }
  };

  for (const d of desired) {
    const row = rowById.get(d.eventId);
    if (!row) await guard(d.eventId, () => pushOne(token, cal, d, false));
    else if (row.status === "cancelled") {
      // Lo borraste en Google: solo se recrea si en la app cambió algo después
      if (differs(d, row)) await guard(d.eventId, () => pushOne(token, cal, d, true));
    } else if (differs(d, row)) await guard(d.eventId, () => pushOne(token, cal, d, true));
  }
  // Tarea completada/borrada, o sin fecha: se saca el evento
  for (const r of rows) {
    if (!parseEventId(r.gcalEventId) || want.has(r.gcalEventId)) continue;
    await guard(r.gcalEventId, async () => {
      if (r.status !== "cancelled") {
        try { await deleteEvent(token, cal, r.gcalEventId); }
        catch (e) { if (!(e instanceof GoogleApiError && (e.status === 404 || e.status === 410))) throw e; }
      }
      await db.delete(calendarEvents).where(eq(calendarEvents.id, r.id));
    });
  }
  return { changes, errors };
}

// ---------- orquestación ----------
export async function runGoogleSync(): Promise<SyncResult> {
  let token: string | null;
  try { token = await getAccessToken(); }
  catch (e) { return fail(e); }
  if (!token) return { skipped: true, changes: 0 };
  try {
    let changes = await pullPrimary(token);
    let cal = await ensureWinfCalendar(token);
    try { changes += await pullWinf(token, cal); }
    catch (e) {
      if (!(e instanceof GoogleApiError && e.status === 404)) throw e;
      // El calendario ya no existe (lo borraron): se recrea
      await resetWinfCalendar(cal);
      cal = await ensureWinfCalendar(token);
      changes += await pullWinf(token, cal);
    }
    const push = await pushWinf(token, cal);
    changes += push.changes;
    const error = push.errors.length ? push.errors.slice(0, 3).join("; ").slice(0, 500) : null;
    await setState(PRIMARY, { lastSyncedAt: new Date(), lastError: error });
    return { changes, error: error ?? undefined };
  } catch (e) {
    return fail(e);
  }
}

async function fail(e: unknown): Promise<SyncResult> {
  const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
  await setState(PRIMARY, { lastError: msg }).catch(() => {});
  return { changes: 0, error: msg };
}

/** Desconectar: borra el token y todo lo sincronizado (queda limpio para reconectar). */
export async function wipeGoogleData() {
  await db.delete(oauthTokens).where(eq(oauthTokens.provider, "google"));
  await db.delete(calendarEvents);
  // El id del calendario "WINF Agenda" se conserva fuera: al reconectar se vuelve a buscar por nombre
  await db.delete(gcalSyncState);
}
