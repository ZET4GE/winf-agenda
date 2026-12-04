import type { HTMLAttributes } from "react";
import { cn } from "./cn";

export type Tone = "brand" | "ok" | "warn" | "danger" | "info" | "neutral";

/** Punto de color chico; el resto del badge es neutro (ESTILO.md: tonos apagados). */
const dots: Record<Tone, string> = {
  brand: "bg-niebla",
  ok: "bg-pulso",
  warn: "bg-ambar",
  danger: "bg-rojo",
  info: "bg-iris",
  neutral: "",
};

export function Badge({ tone = "neutral", dot, className, children, ...p }:
  HTMLAttributes<HTMLSpanElement> & { tone?: Tone; dot?: string }) {
  const d = dot ?? dots[tone];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-md border border-filete px-1.5 py-px text-[12px] leading-5 text-niebla", className)} {...p}>
      {d && <span aria-hidden className={cn("size-1.5 rounded-full", d)} />}
      {children}
    </span>
  );
}
