import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

export function Section({ title, count, tone, action, children, className }:
  { title: string; count?: number; tone?: "warn"; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 className={cn("flex items-center gap-2 text-sm font-semibold uppercase tracking-wide", tone === "warn" ? "text-warn" : "text-muted")}>
          {title}
          {count != null && <span className="rounded-full bg-surface-2 px-2 text-xs normal-case tabular-nums text-fg">{count}</span>}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex items-start justify-between gap-3">
      <div>
        <h1 className="text-[28px] font-semibold leading-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
