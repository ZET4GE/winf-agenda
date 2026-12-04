import type { HTMLAttributes } from "react";
import { cn } from "./cn";

export function Card({ className, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl border border-filete bg-carbono p-4 transition-colors duration-150 hover:border-filete-hover transition-colors duration-150 hover:border-filete-hover", className)} {...p} />;
}
