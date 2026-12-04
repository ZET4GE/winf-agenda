import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";
import type { Alert } from "./types";

const hrefFor = (a: Alert) =>
  a.entityType === "prospect" ? `/pipeline/${a.entityId}` : a.entityType === "kr" ? "/objetivos" : a.entityType === "inbox" ? "/inbox" : "/tareas";

export function AlertList({ alerts }: { alerts: Alert[] }) {
  return (
    <ul className="space-y-2">
      {alerts.map((a) => (
        <li key={`${a.kind}-${a.entityId}`}>
          <Link href={hrefFor(a)} className="flex min-h-14 items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 hover:bg-surface-2">
            <Icon name="alert" className={cn(a.severity === "high" ? "text-warn" : "text-muted")} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px]">{a.title}</span>
              <span className="block text-xs text-muted">{a.detail}</span>
            </span>
            <Icon name="chevron" size={18} className="text-muted" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
