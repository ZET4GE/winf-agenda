import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

export function Section({ title, count, tone, action, children, className }:
  { title: string; count?: number; tone?: "warn"; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[12px] font-medium tracking-normal text-tenue">
          {tone === "warn" && <span aria-hidden className="size-1.5 rounded-full bg-ambar" />}
          <span className={tone === "warn" ? "text-ambar" : undefined}>{title}</span>
          {count != null && <span className="font-mono text-[11px] tabular-nums text-tenue">{count}</span>}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex items-start justify-between gap-3">
      <div>
        <h1 className="text-[28px] leading-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-[13px] text-tenue">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
