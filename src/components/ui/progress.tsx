import { cn } from "./cn";

/** value y expected van de 0 a 1. `expected` dibuja la marca del ritmo esperado. */
export function Progress({ value, expected, behind, label }:
  { value: number; expected?: number; behind?: boolean; label: string }) {
  const v = Math.max(0, Math.min(1, value));
  const e = expected == null ? null : Math.max(0, Math.min(1, expected));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}
      className="relative h-1 w-full rounded-full bg-grafito">
      <div className={cn("h-full rounded-full transition-[width]", behind ? "bg-ambar" : "bg-niebla")} style={{ width: `${v * 100}%` }} />
      {e != null && (
        <span aria-hidden className="absolute -top-1 h-3 w-px bg-niebla" style={{ left: `calc(${e * 100}% - 1px)` }} title="Ritmo esperado" />
      )}
    </div>
  );
}
