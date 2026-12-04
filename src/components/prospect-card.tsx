import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";
import { PROSPECT_PRIORITY_LABELS, STAGE_LABELS } from "@/lib/labels";
import { dayOf, isPast, relDay } from "./format";
import type { Prospect } from "./types";

export function PriorityBadge({ p }: { p: Prospect["priority"] }) {
  return <span className={cn("grid size-5 shrink-0 place-items-center rounded border font-mono text-[11px]", PROSPECT_PRIORITY_LABELS[p].badge)} aria-label={PROSPECT_PRIORITY_LABELS[p].label}>{p}</span>;
}

export function ProspectCard({ p, showStage, footer }: { p: Prospect; showStage?: boolean; footer?: React.ReactNode }) {
  const day = dayOf(p.nextActionAt);
  const late = isPast(day);
  return (
    <div className="rounded-xl border border-filete bg-carbono transition-colors duration-150 hover:border-filete-hover">
      <Link href={`/pipeline/${p.id}`} className="block rounded-xl p-3">
        <div className="flex items-start gap-2.5">
          <PriorityBadge p={p.priority} />
          <div className="min-w-0 flex-1">
            <p className="font-medium leading-snug text-titulo">{p.company}</p>
            <p className="mt-0.5 truncate text-[12px] text-tenue">
              {p.city ?? "Sin localidad"}{p.industry ? ` · ${p.industry}` : ""}
            </p>
          </div>
          {showStage && <Badge dot={STAGE_LABELS[p.stage].dot}>{STAGE_LABELS[p.stage].label}</Badge>}
        </div>
        <p className={cn("mt-2.5 flex items-start gap-1.5 text-[13px]", p.nextAction ? "text-niebla" : "text-tenue italic")}>
          <Icon name="arrow" size={14} className="mt-0.5 shrink-0 text-tenue" />
          <span>{p.nextAction ? <>{p.nextAction}{day && <span className={cn("not-italic font-mono text-[12px]", late ? "text-ambar" : "text-tenue")}> · {late ? "para retomar, " : ""}{relDay(day)}</span>}</> : "Sin próxima acción: ¿qué vas a hacer?"}</span>
        </p>
      </Link>
      {footer && <div className="border-t border-filete p-2">{footer}</div>}
    </div>
  );
}
