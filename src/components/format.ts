import { differenceInCalendarDays, parseISO } from "date-fns";
import { relDay, todayStr, fmtDate } from "@/lib/dates";

export { relDay, fmtDate };

export function isPast(day: string | null | undefined) {
  return !!day && day < todayStr();
}

/** yyyy-MM-dd de un instante (en zona de la app) */
export function dayOf(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Cordoba" }).format(new Date(d));
}

export function agoLabel(d: Date | string | null | undefined) {
  const day = dayOf(d);
  if (!day) return "";
  const n = differenceInCalendarDays(parseISO(todayStr()), parseISO(day));
  if (n <= 0) return "hoy";
  if (n === 1) return "ayer";
  return `hace ${n} días`;
}

export function waLink(phone: string | null | undefined, text?: string) {
  if (!phone) return null;
  let d = phone.replace(/\D/g, "");
  if (!d) return null;
  if (!d.startsWith("54")) d = "54" + d.replace(/^0+/, "");
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
export function telLink(phone: string | null | undefined) {
  const d = phone?.replace(/[^\d+]/g, "");
  return d ? `tel:${d}` : null;
}
