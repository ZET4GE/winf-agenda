// Mapeos puros app <-> Google Calendar (sin base ni red): testeables.
import type { GEvent } from "./api";

export const WINF_CALENDAR_NAME = "WINF Agenda";
export const DEFAULT_MIN = 30;
export type Kind = "task" | "prospect";

type TaskLike = {
  id: string; title: string; notes: string | null; status: string;
  scheduledStart: Date | null; scheduledEnd: Date | null; estimateMin: number | null; lastActivityAt: Date;
};
type ProspectLike = {
  id: string; company: string; city: string | null; phone: string | null; stage: string;
  nextAction: string | null; nextActionAt: Date | null; updatedAt: Date;
};

export type DesiredEvent = {
  eventId: string; kind: Kind; refId: string;
  title: string; start: Date; end: Date; updatedAt: Date;
  body: Record<string, unknown>;
};

/** IDs deterministas: 't'/'p' + uuid sin guiones (hex ⊂ base32hex, lo que Google acepta). Evita guardar el id. */
export const eventIdFor = (kind: Kind, uuid: string) => (kind === "task" ? "t" : "p") + uuid.replace(/-/g, "").toLowerCase();

export function parseEventId(eventId: string): { kind: Kind; refId: string } | null {
  const m = /^([tp])([0-9a-f]{32})$/.exec(eventId);
  if (!m) return null;
  const h = m[2];
  return { kind: m[1] === "t" ? "task" : "prospect", refId: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` };
}

/** Vínculo de un evento de Google con una tarea/prospecto: primero extendedProperties, si no el id. */
export function linkOf(ev: Pick<GEvent, "id" | "extendedProperties">): { kind: Kind; refId: string } | null {
  const p = ev.extendedProperties?.private;
  if (p?.winfTaskId) return { kind: "task", refId: p.winfTaskId };
  if (p?.winfProspectId) return { kind: "prospect", refId: p.winfProspectId };
  return parseEventId(ev.id);
}

const addMin = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);
const OPEN = ["todo", "doing", "waiting"];

export function taskToEvent(t: TaskLike, tz: string): DesiredEvent | null {
  if (!t.scheduledStart || !OPEN.includes(t.status)) return null;
  const start = t.scheduledStart;
  const end = t.scheduledEnd && t.scheduledEnd > start ? t.scheduledEnd : addMin(start, t.estimateMin && t.estimateMin > 0 ? t.estimateMin : DEFAULT_MIN);
  const eventId = eventIdFor("task", t.id);
  return {
    eventId, kind: "task", refId: t.id, title: t.title, start, end, updatedAt: t.lastActivityAt,
    body: {
      id: eventId, status: "confirmed", summary: t.title, description: t.notes ?? "",
      start: { dateTime: start.toISOString(), timeZone: tz }, end: { dateTime: end.toISOString(), timeZone: tz },
      extendedProperties: { private: { winfTaskId: t.id } },
    },
  };
}

export function prospectToEvent(p: ProspectLike, tz: string): DesiredEvent | null {
  if (!p.nextActionAt || p.stage === "won" || p.stage === "lost") return null;
  const start = p.nextActionAt, end = addMin(start, DEFAULT_MIN);
  const title = p.nextAction ? `Prospecto: ${p.company} — ${p.nextAction}` : `Prospecto: ${p.company}`;
  const eventId = eventIdFor("prospect", p.id);
  return {
    eventId, kind: "prospect", refId: p.id, title, start, end, updatedAt: p.updatedAt,
    body: {
      id: eventId, status: "confirmed", summary: title,
      description: [p.city, p.phone].filter(Boolean).join(" · "),
      start: { dateTime: start.toISOString(), timeZone: tz }, end: { dateTime: end.toISOString(), timeZone: tz },
      extendedProperties: { private: { winfProspectId: p.id } },
    },
  };
}

export type Snapshot = { title: string | null; startAt: Date | null; endAt: Date | null };
const same = (a: Date | null, b: Date | null) => (a?.getTime() ?? null) === (b?.getTime() ?? null);

/** ¿El estado actual de la app difiere de lo último sincronizado? */
export const differs = (d: Pick<DesiredEvent, "title" | "start" | "end">, s: Snapshot) =>
  d.title !== s.title || !same(d.start, s.startAt) || !same(d.end, s.endAt);

/** Conflicto (cambió en ambos lados): gana el `updated` más reciente; empate → la app. */
export function resolveConflict(appUpdated: Date | null | undefined, googleUpdated: Date | null | undefined): "app" | "google" {
  if (!googleUpdated) return "app";
  if (!appUpdated) return "google";
  return googleUpdated.getTime() > appUpdated.getTime() ? "google" : "app";
}

/** Fecha/hora de un evento de Google a Date. Todo-el-día: medianoche de esa fecha en la zona dada (offset fijo). */
export function parseGTime(t: { dateTime?: string; date?: string } | undefined, offset = "-03:00"): { at: Date | null; allDay: boolean } {
  if (t?.dateTime) { const d = new Date(t.dateTime); return { at: Number.isNaN(d.getTime()) ? null : d, allDay: false }; }
  if (t?.date) { const d = new Date(`${t.date}T00:00:00${offset}`); return { at: Number.isNaN(d.getTime()) ? null : d, allDay: true }; }
  return { at: null, allDay: false };
}
