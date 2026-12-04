// Lógica pura del worker (sin DB ni red): se testea con vitest.
import { addDays, format, parseISO, isValid } from "date-fns";

export const AR_OFFSET = "-03:00"; // America/Argentina/Cordoba no tiene DST

export type TaskInput = { title: string; dueDate: string | null };

/** "/t llamar a Juan mañana" → { title, dueDate }. today = yyyy-MM-dd en la zona de la app. */
export function parseTaskInput(raw: string, today: string): TaskInput | { error: string } {
  const text = raw.trim().replace(/\s+/g, " ");
  if (!text) return { error: "Falta el texto de la tarea." };
  const words = text.split(" ");
  const last = words[words.length - 1].toLowerCase();
  let dueDate: string | null = null;
  let consumed = false;

  if (last === "hoy") { dueDate = today; consumed = true; }
  else if (last === "mañana" || last === "manana") { dueDate = format(addDays(parseISO(today), 1), "yyyy-MM-dd"); consumed = true; }
  else {
    const m = /^(\d{1,2})\/(\d{1,2})$/.exec(last);
    if (m) {
      const day = Number(m[1]);
      const month = Number(m[2]);
      const year = Number(today.slice(0, 4));
      const build = (y: number) => {
        const d = parseISO(`${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
        return isValid(d) && d.getDate() === day && d.getMonth() + 1 === month ? format(d, "yyyy-MM-dd") : null;
      };
      let cand = build(year);
      if (cand && cand < today) cand = build(year + 1); // dd/mm ya pasado → año próximo
      if (!cand) return { error: `Fecha inválida: ${last}` };
      dueDate = cand;
      consumed = true;
    }
  }
  const title = (consumed ? words.slice(0, -1) : words).join(" ").trim();
  if (!title) return { error: "Falta el texto de la tarea." };
  return { title, dueDate };
}

export type ChatAccess = "allowed" | "denied" | "unconfigured";

/** Filtro de chat: sin TELEGRAM_ALLOWED_CHAT_ID solo se informa el chat_id. */
export function chatAccess(chatId: number | string, allowed: string | undefined | null): ChatAccess {
  const a = (allowed ?? "").trim();
  if (!a) return "unconfigured";
  return String(chatId) === a ? "allowed" : "denied";
}

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** Mañana 09:00 hora Argentina como Date. */
export function tomorrowAt9(today: string): Date {
  return new Date(`${format(addDays(parseISO(today), 1), "yyyy-MM-dd")}T09:00:00${AR_OFFSET}`);
}

export const escapeLike = (s: string) => s.replace(/[%_\\]/g, (c) => "\\" + c);
