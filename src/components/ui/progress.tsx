import { cn } from "./cn";

/** value y expected van de 0 a 1. `expected` dibuja la marca del ritmo esperado. */
export function Progress({ value, expected, behind, label }:
  { value: number; expected?: number; behind?: boolean; label: string }) {
  const v = Math.max(0, Math.min(1, value));
  const e = expected == null ? null : Math.max(0, Math.min(1, expected));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}
      className="relative h-2.5 w-full rounded-full bg-surface-2">
      <div className={cn("h-full rounded-full transition-[width]", behind ? "bg-warn" : "bg-brand")} style={{ width: `${v * 100}%` }} />
      {e != null && (
        <span aria-hidden className="absolute -top-1 h-[18px] w-0.5 rounded bg-fg/80" style={{ left: `calc(${e * 100}% - 1px)` }} title="Ritmo esperado" />
      )}
    </div>
  );
}
