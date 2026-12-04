import type { HTMLAttributes } from "react";
import { cn } from "./cn";

export type Tone = "brand" | "ok" | "warn" | "danger" | "info" | "neutral";

const tones: Record<Tone, string> = {
  brand: "bg-brand/15 text-brand border-brand/30",
  ok: "bg-ok/15 text-ok border-ok/30",
  warn: "bg-warn/15 text-warn border-warn/30",
  danger: "bg-danger/15 text-danger border-danger/30",
  info: "bg-info/15 text-info border-info/30",
  neutral: "bg-surface-2 text-muted border-line",
};

export function Badge({ tone = "neutral", className, ...p }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium leading-5", tones[tone], className)} {...p} />
  );
}
