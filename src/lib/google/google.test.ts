import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, like } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db } from "@/db";
import { calendarEvents, gcalSyncState, oauthTokens, prospects, tasks } from "@/db/schema";
import { decryptToken, encryptToken, getEncKey } from "./crypto";
import { parseAppUrl, redirectUri } from "./config";
import { signState, verifyState } from "./state";
import {
  differs, eventIdFor, linkOf, parseEventId, parseGTime, prospectToEvent, resolveConflict, taskToEvent,
} from "./map";
import { GoogleApiError, GoogleAuthError, listEvents, refreshAccessToken, resetTokenCache } from "./api";
import { runGoogleSync } from "./sync";

const KEY = randomBytes(32).toString("base64");
const TZ = "America/Argentina/Cordoba";

describe("cifrado del token", () => {
  it("cifra y descifra (y no repite el texto cifrado)", () => {
    const k = getEncKey(KEY);
    const a = encryptToken("1//refresh-token-secreto", k), b = encryptToken("1//refresh-token-secreto", k);
    expect(a).not.toContain("secreto");
    expect(a).not.toBe(b);
    expect(decryptToken(a, k)).toBe("1//refresh-token-secreto");
  });
  it("falla con otra clave o con el texto alterado", () => {
    const enc = encryptToken("abc", getEncKey(KEY));
    expect(() => decryptToken(enc, getEncKey(randomBytes(32).toString("base64")))).toThrow();
    const [v, iv, tag, ct] = enc.split(":");
    const flipped = Buffer.from(ct, "base64"); flipped[0] ^= 1;
    expect(() => decryptToken([v, iv, tag, flipped.toString("base64")].join(":"), getEncKey(KEY))).toThrow();
    expect(() => decryptToken("basura", getEncKey(KEY))).toThrow();
  });
  it("exige 32 bytes", () => {
    expect(() => getEncKey(undefined as unknown as string)).toThrow(/falta|TOKEN_ENC_KEY/);
    expect(() => getEncKey(randomBytes(16).toString("base64"))).toThrow(/32 bytes/);
  });
});

describe("APP_URL y state", () => {
  it("valida APP_URL y arma el redirect URI", () => {
    expect(redirectUri(parseAppUrl("https://agenda.winf.com.ar/"))).toBe("https://agenda.winf.com.ar/api/google/callback");
    expect(parseAppUrl("http://localhost:3000")).toBe("http://localhost:3000");
    expect(() => parseAppUrl("http://agenda.winf.com.ar")).toThrow(/https/);
    expect(() => parseAppUrl("https://agenda.winf.com.ar/app")).toThrow(/path/);
    expect(() => parseAppUrl("no es url")).toThrow();
    expect(() => parseAppUrl("")).toThrow(/falta/);
  });
  it("el state solo vale con su nonce de cookie", async () => {
    const { state, nonce } = await signState();
    expect(await verifyState(state, nonce)).toBe(true);
    expect(await verifyState(state, "otro")).toBe(false);
    expect(await verifyState(state, undefined)).toBe(false);
    expect(await verifyState(state + "x", nonce)).toBe(false);
    expect(await verifyState("abc.def.ghi", nonce)).toBe(false);
  });
});

describe("mapeo app <-> evento", () => {
  const id = "0b9e4f5a-1c2d-4e3f-8a9b-0c1d2e3f4a5b";
  const start = new Date("2026-12-10T13:00:00Z");
  const task = { id, title: "Instalar Starlink", notes: "Calle 1", status: "todo", scheduledStart: start, scheduledEnd: null, estimateMin: null, lastActivityAt: new Date() };

  it("ids deterministas válidos para Google y reversibles", () => {
    const e = eventIdFor("task", id);
    expect(e).toMatch(/^t[0-9a-v]{32}$/);
    expect(parseEventId(e)).toEqual({ kind: "task", refId: id });
    expect(parseEventId(eventIdFor("prospect", id))?.kind).toBe("prospect");
    expect(parseEventId("cualquiera")).toBeNull();
  });
  it("tarea -> evento: 30 min por defecto, estimateMin y extendedProperties", () => {
    const ev = taskToEvent(task, TZ)!;
    expect(ev.end.getTime() - start.getTime()).toBe(30 * 60_000);
    expect(ev.body).toMatchObject({ summary: "Instalar Starlink", description: "Calle 1", extendedProperties: { private: { winfTaskId: id } } });
    expect((ev.body.start as { dateTime: string }).dateTime).toBe(start.toISOString());
    expect(taskToEvent({ ...task, estimateMin: 90 }, TZ)!.end.getTime() - start.getTime()).toBe(90 * 60_000);
    const end = new Date("2026-12-10T15:00:00Z");
    expect(taskToEvent({ ...task, scheduledEnd: end }, TZ)!.end).toEqual(end);
    expect(taskToEvent({ ...task, scheduledEnd: start }, TZ)!.end.getTime() - start.getTime()).toBe(30 * 60_000); // fin inválido
  });
  it("tarea completada, cancelada o sin fecha no genera evento", () => {
    expect(taskToEvent({ ...task, status: "done" }, TZ)).toBeNull();
    expect(taskToEvent({ ...task, status: "cancelled" }, TZ)).toBeNull();
    expect(taskToEvent({ ...task, scheduledStart: null }, TZ)).toBeNull();
  });
  it("prospecto -> evento 'Prospecto: <empresa> — <acción>' de 30 min; won/lost no", () => {
    const p = { id, company: "Panadería López", city: "Morteros", phone: "3562", stage: "contacted", nextAction: "Llevar presupuesto", nextActionAt: start, updatedAt: new Date() };
    const ev = prospectToEvent(p, TZ)!;
    expect(ev.title).toBe("Prospecto: Panadería López — Llevar presupuesto");
    expect(ev.end.getTime() - start.getTime()).toBe(30 * 60_000);
    expect(ev.body).toMatchObject({ extendedProperties: { private: { winfProspectId: id } } });
    expect(prospectToEvent({ ...p, nextAction: null }, TZ)!.title).toBe("Prospecto: Panadería López");
    expect(prospectToEvent({ ...p, stage: "won" }, TZ)).toBeNull();
    expect(prospectToEvent({ ...p, nextActionAt: null }, TZ)).toBeNull();
  });
  it("linkOf prioriza extendedProperties y cae al id; differs compara título y fechas", () => {
    expect(linkOf({ id: "x", extendedProperties: { private: { winfTaskId: id } } })).toEqual({ kind: "task", refId: id });
    expect(linkOf({ id: eventIdFor("prospect", id) })).toEqual({ kind: "prospect", refId: id });
    expect(linkOf({ id: "abc" })).toBeNull();
    const d = taskToEvent(task, TZ)!;
    expect(differs(d, { title: d.title, startAt: d.start, endAt: new Date(d.end) })).toBe(false);
    expect(differs(d, { title: d.title, startAt: new Date(d.start.getTime() + 1), endAt: d.end })).toBe(true);
    expect(differs(d, { title: "otro", startAt: d.start, endAt: d.end })).toBe(true);
  });
  it("eventos de todo el día se anclan a medianoche local", () => {
    expect(parseGTime({ date: "2026-12-10" })).toEqual({ at: new Date("2026-12-10T03:00:00Z"), allDay: true });
    expect(parseGTime({ dateTime: "2026-12-10T10:00:00-03:00" }).allDay).toBe(false);
    expect(parseGTime(undefined).at).toBeNull();
  });
});

describe("resolución de conflictos por updated", () => {
  const t = (s: string) => new Date(s);
  it("gana el más reciente; empate o sin dato de Google → la app", () => {
    expect(resolveConflict(t("2026-12-01T10:00:00Z"), t("2026-12-01T11:00:00Z"))).toBe("google");
    expect(resolveConflict(t("2026-12-01T12:00:00Z"), t("2026-12-01T11:00:00Z"))).toBe("app");
    expect(resolveConflict(t("2026-12-01T11:00:00Z"), t("2026-12-01T11:00:00Z"))).toBe("app");
    expect(resolveConflict(t("2026-12-01T11:00:00Z"), null)).toBe("app");
    expect(resolveConflict(null, t("2026-12-01T11:00:00Z"))).toBe("google");
  });
});

describe("cliente Google con fetch mockeado", () => {
  beforeAll(() => { process.env.GOOGLE_CLIENT_ID = "cid"; process.env.GOOGLE_CLIENT_SECRET = "sec"; });
  afterEach(() => vi.unstubAllGlobals());

  it("refresca el access token", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ access_token: "AT", expires_in: 3600 }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const r = await refreshAccessToken("RT");
    expect(r.accessToken).toBe("AT");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    expect(String(init.body)).toContain("grant_type=refresh_token");
  });
  it("invalid_grant => GoogleAuthError (hay que reconectar)", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: "invalid_grant", error_description: "Token expired" }), { status: 400 }));
    await expect(refreshAccessToken("RT")).rejects.toBeInstanceOf(GoogleAuthError);
  });
  it("410 se propaga con su status", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: { message: "Gone", errors: [{ reason: "fullSyncRequired" }] } }), { status: 410 }));
    await expect(listEvents("AT", "primary", { syncToken: "x" })).rejects.toMatchObject({ status: 410, reason: "fullSyncRequired" });
    await expect(listEvents("AT", "primary", {})).rejects.toBeInstanceOf(GoogleApiError);
  });
});

// ---------- sync completa contra un Google falso ----------
describe("runGoogleSync (Google falso)", () => {
  const TAG = `__gcal_${Date.now()}`;
  const WINF = "winfcal123";
  type Call = { method: string; path: string; body?: Record<string, unknown>; query: URLSearchParams };
  let calls: Call[] = [];
  let primaryItems: object[] = [];
  let primary410Once = false;
  let winfItems: object[] = [];
  let etagN = 0;
  const store = new Map<string, Record<string, unknown>>(); // eventos de WINF Agenda en el "servidor"
  let taskId = "", prospectId = "";

  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
  async function fakeFetch(input: URL | string | Request, init?: RequestInit) {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url);
    const method = init?.method ?? "GET";
    const body = init?.body && typeof init.body === "string" && init.body.startsWith("{") ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
    if (url.host === "oauth2.googleapis.com") return json({ access_token: "AT", expires_in: 3600 });
    const path = url.pathname.replace("/calendar/v3", "");
    calls.push({ method, path, body, query: url.searchParams });
    if (path === "/calendars/primary/events") {
      if (url.searchParams.get("syncToken") && primary410Once) { primary410Once = false; return json({ error: { message: "Gone" } }, 410); }
      return json({ items: primaryItems, nextSyncToken: "SYNC-P" });
    }
    if (path === "/users/me/calendarList") return json({ items: [] });
    if (path === "/calendars" && method === "POST") return json({ id: WINF, summary: body?.summary });
    if (path === `/calendars/${WINF}/events` && method === "GET") return json({ items: winfItems, nextSyncToken: "SYNC-W" });
    if (path === `/calendars/${WINF}/events` && method === "POST") {
      const id = String(body!.id);
      if (store.has(id)) return json({ error: { message: "exists" } }, 409);
      const ev = { ...body, etag: `"e${++etagN}"`, updated: new Date().toISOString() };
      store.set(id, ev);
      return json(ev);
    }
    const m = new RegExp(`^/calendars/${WINF}/events/(.+)$`).exec(path);
    if (m && method === "PUT") { const ev = { ...body, etag: `"e${++etagN}"`, updated: new Date().toISOString() }; store.set(m[1], ev); return json(ev); }
    if (m && method === "DELETE") { store.delete(m[1]); return new Response(null, { status: 204 }); }
    return json({ error: { message: `ruta no simulada ${method} ${path}` } }, 500);
  }

  beforeAll(async () => {
    process.env.TOKEN_ENC_KEY = KEY;
    await db.delete(calendarEvents); await db.delete(gcalSyncState); await db.delete(oauthTokens);
    await db.insert(oauthTokens).values({ provider: "google", refreshTokenEnc: encryptToken("RT") });
    const [t] = await db.insert(tasks).values({ title: `${TAG} tarea`, scheduledStart: new Date("2026-12-10T13:00:00Z"), scheduledEnd: new Date("2026-12-10T14:00:00Z") }).returning({ id: tasks.id });
    taskId = t.id;
    const [p] = await db.insert(prospects).values({ company: `${TAG} Empresa`, city: TAG, nextAction: "Llamar", nextActionAt: new Date("2026-12-11T12:00:00Z") }).returning({ id: prospects.id });
    prospectId = p.id;
    resetTokenCache();
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await db.delete(tasks).where(like(tasks.title, `${TAG}%`));
    await db.delete(prospects).where(eq(prospects.city, TAG));
    await db.delete(calendarEvents); await db.delete(gcalSyncState); await db.delete(oauthTokens);
  });

  const run = async () => { calls = []; vi.stubGlobal("fetch", fakeFetch); return runGoogleSync(); };
  // La base de dev puede tener otras tareas agendadas: solo cuentan las llamadas sobre los ítems de este test
  const mine = (c: Call) => c.path.includes(eventIdFor("task", taskId)) || c.path.includes(eventIdFor("prospect", prospectId))
    || [eventIdFor("task", taskId), eventIdFor("prospect", prospectId)].includes(String(c.body?.id));
  const writes = () => calls.filter((c) => ["POST", "PUT", "DELETE"].includes(c.method) && c.path !== "/calendars" && mine(c));

  it("primera sync: crea el calendario, lee primary y refleja tarea y prospecto", async () => {
    primaryItems = [{ id: "ev1", status: "confirmed", etag: '"p1"', summary: "Reunión", start: { dateTime: "2026-12-10T12:00:00Z" }, end: { dateTime: "2026-12-10T12:30:00Z" }, updated: "2026-12-01T00:00:00Z" }];
    const r = await run();
    expect(r.error).toBeUndefined();
    expect(calls.some((c) => c.method === "POST" && c.path === "/calendars" && c.body?.summary === "WINF Agenda")).toBe(true);
    const posts = writes().filter((c) => c.method === "POST");
    expect(posts).toHaveLength(2);
    expect(store.get(eventIdFor("task", taskId))).toMatchObject({ summary: `${TAG} tarea` });
    expect(store.get(eventIdFor("prospect", prospectId))?.summary).toBe(`Prospecto: ${TAG} Empresa — Llamar`);
    const rows = await db.select().from(calendarEvents).where(eq(calendarEvents.gcalCalendarId, "primary"));
    expect(rows.map((x) => x.title)).toEqual(["Reunión"]);
    const [st] = await db.select().from(gcalSyncState).where(eq(gcalSyncState.gcalCalendarId, "primary"));
    expect(st.syncToken).toBe("SYNC-P");
    expect(st.lastSyncedAt).not.toBeNull();
    expect(st.lastError).toBeNull();
  });

  it("es idempotente: la segunda corrida no escribe nada en Google", async () => {
    winfItems = [...store.entries()].map(([id, ev]) => ({ id, status: "confirmed", ...ev })); // Google devuelve el eco de lo creado
    const r = await run();
    expect(r.error).toBeUndefined();
    expect(writes()).toHaveLength(0);
    expect(calls.filter((c) => c.path === "/calendars" && c.method === "POST")).toHaveLength(0);
  });

  it("410 en primary => sync completa y borra lo que ya no está", async () => {
    primary410Once = true;
    primaryItems = [];
    winfItems = [];
    const r = await run();
    expect(r.error).toBeUndefined();
    const evCalls = calls.filter((c) => c.path === "/calendars/primary/events");
    expect(evCalls).toHaveLength(2);
    expect(evCalls[0].query.get("syncToken")).toBe("SYNC-P");
    expect(evCalls[1].query.get("syncToken")).toBeNull();
    expect(evCalls[1].query.get("timeMin")).not.toBeNull();
    expect(await db.select().from(calendarEvents).where(eq(calendarEvents.gcalCalendarId, "primary"))).toHaveLength(0);
  });

  it("si cambia la tarea en la app, hace update", async () => {
    await db.update(tasks).set({ scheduledStart: new Date("2026-12-10T15:00:00Z"), scheduledEnd: new Date("2026-12-10T16:00:00Z") }).where(eq(tasks.id, taskId));
    winfItems = [];
    await run();
    const puts = writes().filter((c) => c.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(puts[0].path).toContain(eventIdFor("task", taskId));
    expect((store.get(eventIdFor("task", taskId))!.start as { dateTime: string }).dateTime).toBe("2026-12-10T15:00:00.000Z");
  });

  it("si movés el evento en Google (updated más reciente), se actualiza la tarea", async () => {
    const id = eventIdFor("task", taskId);
    const moved = { id, status: "confirmed", etag: '"movido"', summary: `${TAG} tarea`, updated: new Date(Date.now() + 60_000).toISOString(),
      start: { dateTime: "2026-12-12T13:00:00Z" }, end: { dateTime: "2026-12-12T14:00:00Z" },
      extendedProperties: { private: { winfTaskId: taskId } } };
    winfItems = [moved];
    store.set(id, moved);
    const r = await run();
    expect(r.error).toBeUndefined();
    const [t] = await db.select().from(tasks).where(eq(tasks.id, taskId));
    expect(t.scheduledStart?.toISOString()).toBe("2026-12-12T13:00:00.000Z");
    expect(t.scheduledEnd?.toISOString()).toBe("2026-12-12T14:00:00.000Z");
    expect(writes()).toHaveLength(0); // no pisa lo que ganó Google
  });

  it("conflicto con cambio en ambos lados: gana la app si su updated es más nuevo", async () => {
    const id = eventIdFor("task", taskId);
    // la app cambia ahora (lastActivityAt = now) y Google tiene un movimiento más viejo
    await db.update(tasks).set({ scheduledStart: new Date("2026-12-13T13:00:00Z"), scheduledEnd: new Date("2026-12-13T14:00:00Z") }).where(eq(tasks.id, taskId));
    winfItems = [{ id, status: "confirmed", etag: '"viejo"', summary: `${TAG} tarea`, updated: new Date(Date.now() - 3600_000).toISOString(),
      start: { dateTime: "2026-12-14T13:00:00Z" }, end: { dateTime: "2026-12-14T14:00:00Z" }, extendedProperties: { private: { winfTaskId: taskId } } }];
    await run();
    const [t] = await db.select().from(tasks).where(eq(tasks.id, taskId));
    expect(t.scheduledStart?.toISOString()).toBe("2026-12-13T13:00:00.000Z");
    expect((store.get(id)!.start as { dateTime: string }).dateTime).toBe("2026-12-13T13:00:00.000Z");
  });

  it("prospecto con tarea abierta agendada: sin evento propio, y el duplicado existente se borra", async () => {
    const [p2] = await db.insert(prospects).values({ company: `${TAG} Corralón`, city: TAG, nextAction: "Llamar", nextActionAt: new Date("2026-12-12T12:00:00Z") }).returning({ id: prospects.id });
    const pe = eventIdFor("prospect", p2.id);
    winfItems = [];
    await run();
    expect(store.has(pe)).toBe(true); // sin tarea, el prospecto sí tiene evento
    const [t2] = await db.insert(tasks).values({ title: `${TAG} llamar corralón`, prospectId: p2.id, scheduledStart: new Date("2026-12-12T13:00:00Z") }).returning({ id: tasks.id });
    await run();
    expect(calls.some((c) => c.method === "DELETE" && c.path.endsWith(`/${pe}`))).toBe(true);
    expect(store.has(pe)).toBe(false);
    expect(store.has(eventIdFor("task", t2.id))).toBe(true);
    await run(); // no lo vuelve a crear
    expect(calls.some((c) => c.method === "POST" && String(c.body?.id) === pe)).toBe(false);
    await db.delete(tasks).where(eq(tasks.id, t2.id));
    await db.delete(prospects).where(eq(prospects.id, p2.id));
    await run();
  });

  it("tarea completada o prospecto ganado => se borra el evento", async () => {
    await db.update(tasks).set({ status: "done" }).where(eq(tasks.id, taskId));
    await db.update(prospects).set({ stage: "won" }).where(eq(prospects.id, prospectId));
    winfItems = [];
    await run();
    expect(writes().filter((c) => c.method === "DELETE")).toHaveLength(2);
    expect(store.has(eventIdFor("task", taskId)) || store.has(eventIdFor("prospect", prospectId))).toBe(false);
    const rows = await db.select().from(calendarEvents).where(eq(calendarEvents.gcalCalendarId, WINF));
    expect(rows.filter((r) => [eventIdFor("task", taskId), eventIdFor("prospect", prospectId)].includes(r.gcalEventId))).toHaveLength(0);
  });

  it("sin token conectado no hace nada", async () => {
    await db.delete(oauthTokens);
    const r = await run();
    expect(r.skipped).toBe(true);
    expect(calls).toHaveLength(0);
  });
});
