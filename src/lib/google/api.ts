// Cliente mínimo de Google Calendar v3 con fetch directo. Sin googleapis.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { oauthTokens } from "@/db/schema";
import { decryptToken } from "./crypto";
import { googleCredentials } from "./config";

export const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const CAL_BASE = "https://www.googleapis.com/calendar/v3";

export class GoogleApiError extends Error {
  constructor(readonly status: number, message: string, readonly reason?: string) {
    super(message);
    this.name = "GoogleApiError";
  }
}
/** El refresh token ya no sirve (revocado, vencido o credenciales cambiadas): hay que reconectar. */
export class GoogleAuthError extends GoogleApiError {}

export type GEventTime = { dateTime?: string; date?: string; timeZone?: string };
export type GEvent = {
  id: string;
  status?: "confirmed" | "tentative" | "cancelled";
  etag?: string;
  summary?: string;
  description?: string;
  start?: GEventTime;
  end?: GEventTime;
  updated?: string;
  eventType?: string;
  extendedProperties?: { private?: Record<string, string> };
};
export type GEventsPage = { items?: GEvent[]; nextPageToken?: string; nextSyncToken?: string };
export type GCalendar = { id: string; summary?: string; accessRole?: string };

async function errorFrom(res: Response): Promise<GoogleApiError> {
  let msg = `Google respondió ${res.status}`, reason: string | undefined;
  try {
    const j = (await res.json()) as { error?: { message?: string; errors?: { reason?: string }[] } | string; error_description?: string };
    if (typeof j.error === "string") { reason = j.error; msg = j.error_description ?? j.error; }
    else if (j.error) { msg = j.error.message ?? msg; reason = j.error.errors?.[0]?.reason; }
  } catch { /* cuerpo vacío */ }
  return new GoogleApiError(res.status, msg, reason);
}

/** Cambia un refresh token por un access token. */
export async function refreshAccessToken(refreshToken: string): Promise<{ accessToken: string; expiresAt: number }> {
  const cred = googleCredentials();
  if (!cred) throw new GoogleApiError(0, "Faltan GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cred.clientId, client_secret: cred.clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
  });
  if (!res.ok) {
    const e = await errorFrom(res);
    if (e.reason === "invalid_grant" || e.reason === "invalid_client") throw new GoogleAuthError(e.status, "Google rechazó el acceso (reconectá desde Ajustes)", e.reason);
    throw e;
  }
  const j = (await res.json()) as { access_token: string; expires_in?: number };
  return { accessToken: j.access_token, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000 };
}

let cached: { token: string; exp: number; enc: string } | null = null;
export const resetTokenCache = () => { cached = null; };

/** null si Google no está conectado. Siempre mira la base: si desconectaste, el access token cacheado deja de servir. */
export async function getAccessToken(): Promise<string | null> {
  const [row] = await db.select().from(oauthTokens).where(eq(oauthTokens.provider, "google"));
  if (!row) { cached = null; return null; }
  if (cached && cached.enc === row.refreshTokenEnc && cached.exp - 60_000 > Date.now()) return cached.token;
  const { accessToken, expiresAt } = await refreshAccessToken(decryptToken(row.refreshTokenEnc));
  cached = { token: accessToken, exp: expiresAt, enc: row.refreshTokenEnc };
  return accessToken;
}

type Query = Record<string, string | number | boolean | undefined>;

export async function gcal<T = unknown>(token: string, method: string, path: string, opts: { query?: Query; body?: unknown } = {}): Promise<T> {
  const url = new URL(CAL_BASE + path);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
  const res = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(opts.body ? { "content-type": "application/json" } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401) { cached = null; throw new GoogleAuthError(401, "Token de acceso rechazado", "unauthorized"); }
  if (!res.ok) throw await errorFrom(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const enc = encodeURIComponent;
export const listEvents = (t: string, cal: string, query: Query) => gcal<GEventsPage>(t, "GET", `/calendars/${enc(cal)}/events`, { query });
export const insertEvent = (t: string, cal: string, ev: object) => gcal<GEvent>(t, "POST", `/calendars/${enc(cal)}/events`, { body: ev });
export const updateEvent = (t: string, cal: string, id: string, ev: object) => gcal<GEvent>(t, "PUT", `/calendars/${enc(cal)}/events/${enc(id)}`, { body: ev });
export const deleteEvent = (t: string, cal: string, id: string) => gcal<void>(t, "DELETE", `/calendars/${enc(cal)}/events/${enc(id)}`);
export const listCalendars = (t: string) => gcal<{ items?: GCalendar[] }>(t, "GET", "/users/me/calendarList", { query: { minAccessRole: "owner" } });
export const createCalendar = (t: string, summary: string, timeZone: string) => gcal<GCalendar>(t, "POST", "/calendars", { body: { summary, timeZone } });
