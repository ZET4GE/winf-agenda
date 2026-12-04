import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";
import { PROSPECT_PRIORITY_LABELS, STAGE_LABELS } from "@/lib/labels";
import { dayOf, isPast, relDay } from "./format";
import type { Prospect } from "./types";

export function PriorityBadge({ p }: { p: Prospect["priority"] }) {
  return <span className={cn("grid size-6 shrink-0 place-items-center rounded-md text-xs font-bold", PROSPECT_PRIORITY_LABELS[p].badge)} aria-label={PROSPECT_PRIORITY_LABELS[p].label}>{p}</span>;
}

export function ProspectCard({ p, showStage, footer }: { p: Prospect; showStage?: boolean; footer?: React.ReactNode }) {
  const day = dayOf(p.nextActionAt);
  const late = isPast(day);
  return (
    <div className="rounded-xl border border-line bg-surface">
      <Link href={`/pipeline/${p.id}`} className="block rounded-xl p-3 hover:bg-surface-2">
        <div className="flex items-start gap-2">
          <PriorityBadge p={p.priority} />
          <div className="min-w-0 flex-1">
            <p className="font-medium leading-snug">{p.company}</p>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
              <Icon name="pin" size={13} />{p.city ?? "Sin localidad"}{p.industry ? ` · ${p.industry}` : ""}
            </p>
          </div>
          {showStage && <Badge className={STAGE_LABELS[p.stage].badge + " !border-0"}>{STAGE_LABELS[p.stage].label}</Badge>}
        </div>
        <p className={cn("mt-2 flex items-start gap-1.5 text-[13px]", p.nextAction ? (late ? "text-warn" : "text-fg") : "text-muted italic")}>
          <Icon name="arrow" size={14} className="mt-0.5 shrink-0" />
          <span>{p.nextAction ? <>{p.nextAction}{day && <span className="text-muted not-italic"> · {late ? "para retomar, " : ""}{relDay(day)}</span>}</> : "Sin próxima acción: ¿qué vas a hacer?"}</span>
        </p>
      </Link>
      {footer && <div className="border-t border-line p-2">{footer}</div>}
    </div>
  );
}
