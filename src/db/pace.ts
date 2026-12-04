import { differenceInCalendarDays, parseISO } from "date-fns";

export type Pace = { progress: number; expected: number; behind: boolean };

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/**
 * Ritmo de un KR. progress = avance real (0–1); expected = fracción del período del objetivo
 * transcurrida a `today` (0–1); behind = progress < expected - 0.1.
 * Fechas en formato yyyy-MM-dd.
 */
export function computePace(
  kr: { startValue: number; targetValue: number; currentValue: number },
  period: { periodStart: string; periodEnd: string },
  today: string,
): Pace {
  const span = kr.targetValue - kr.startValue;
  const progress = span === 0 ? (kr.currentValue >= kr.targetValue ? 1 : 0) : clamp01((kr.currentValue - kr.startValue) / span);
  const total = differenceInCalendarDays(parseISO(period.periodEnd), parseISO(period.periodStart));
  const elapsed = differenceInCalendarDays(parseISO(today), parseISO(period.periodStart));
  const expected = total <= 0 ? (elapsed >= 0 ? 1 : 0) : clamp01(elapsed / total);
  return { progress, expected, behind: progress < expected - 0.1 };
}
