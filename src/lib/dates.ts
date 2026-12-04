import { TZDate } from "@date-fns/tz";
import { format, differenceInCalendarDays, parseISO } from "date-fns";
import { es } from "date-fns/locale";

export const TZ = process.env.APP_TZ ?? "America/Argentina/Cordoba";

export const nowTz = () => new TZDate(Date.now(), TZ);
/** Fecha de hoy en la zona de la app, formato yyyy-MM-dd */
export const todayStr = () => format(nowTz(), "yyyy-MM-dd");

export function fmtDate(d: string | Date | null | undefined, pattern = "dd/MM/yyyy") {
  if (!d) return "";
  const date = typeof d === "string" ? parseISO(d) : new TZDate(d, TZ);
  return format(date, pattern, { locale: es });
}

/** Hora HH:mm en la zona de la app */
export function fmtTime(d: Date | string | null | undefined) {
  if (!d) return "";
  return format(new TZDate(typeof d === "string" ? new Date(d) : d, TZ), "HH:mm");
}

export function relDay(d: string | null | undefined) {
  if (!d) return "";
  const diff = differenceInCalendarDays(parseISO(d), parseISO(todayStr()));
  if (diff === 0) return "hoy";
  if (diff === 1) return "mañana";
  if (diff === -1) return "ayer";
  if (diff < 0) return `hace ${-diff} días`;
  if (diff < 7) return fmtDate(d, "EEEE");
  return fmtDate(d, "dd/MM");
}

export const ars = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
