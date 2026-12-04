import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";
import type { Alert } from "./types";

const hrefFor = (a: Alert) =>
  a.entityType === "prospect" ? `/pipeline/${a.entityId}` : a.entityType === "kr" ? "/objetivos" : a.entityType === "inbox" ? "/inbox" : "/tareas";

export function AlertList({ alerts }: { alerts: Alert[] }) {
  return (
    <ul className="divide-y divide-filete overflow-hidden rounded-xl border border-filete bg-carbono">
      {alerts.map((a) => (
        <li key={`${a.kind}-${a.entityId}`}>
          <Link href={hrefFor(a)} className="flex min-h-12 items-center gap-3 px-3 py-2.5 transition-colors duration-150 hover:bg-obsidiana">
            <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", a.severity === "high" ? "bg-ambar" : "bg-tenue")} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] text-niebla">{a.title}</span>
              <span className="block text-[12px] text-tenue">{a.detail}</span>
            </span>
            <Icon name="chevron" size={18} className="text-tenue" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
