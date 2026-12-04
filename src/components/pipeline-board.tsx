"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icons";
import { Input } from "@/components/ui/fields";
import { cn } from "@/components/ui/cn";
import { STAGE_LABELS, STAGE_ORDER } from "@/lib/labels";
import { MoveStageSheet } from "./move-stage-sheet";
import { ProspectCard } from "./prospect-card";
import { ProspectFormSheet } from "./prospect-form";
import type { Prospect } from "./types";

export function PipelineBoard({ prospects }: { prospects: Prospect[] }) {
  const [q, setQ] = useState("");
  const [prio, setPrio] = useState<string>("all");
  const [moving, setMoving] = useState<Prospect | null>(null);
  const [creating, setCreating] = useState(false);

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    return prospects.filter((p) =>
      (prio === "all" || p.priority === prio) &&
      (!n || [p.company, p.city, p.industry, p.contactName].some((v) => v?.toLowerCase().includes(n))));
  }, [prospects, q, prio]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-48">
          <Icon name="search" size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <Input type="search" aria-label="Buscar prospecto" placeholder="Buscar empresa o localidad" value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" />
        </div>
        <Button onClick={() => setCreating(true)}><Icon name="plus" size={18} />Nuevo</Button>
        <div role="group" aria-label="Filtrar por prioridad" className="flex w-full items-center gap-2 sm:w-auto">
          <span className="text-sm text-muted">Prioridad</span>
          {["all", "A", "B", "C"].map((k) => (
            <button key={k} type="button" aria-pressed={prio === k} onClick={() => setPrio(k)}
              className={cn("min-h-11 flex-1 whitespace-nowrap rounded-full border px-4 text-sm transition sm:flex-none",
                prio === k ? "border-brand bg-brand/15 font-medium text-brand" : "border-line text-muted hover:text-fg")}>
              {k === "all" ? "Todas" : k}
            </button>
          ))}
        </div>
      </div>

      {prospects.length === 0 ? (
        <EmptyState icon="funnel" title="Tu pipeline está vacío" action={<Button onClick={() => setCreating(true)}>Cargar el primer prospecto</Button>}>
          Acá viven las empresas a las que querés venderle. Cargá una, definí qué vas a hacer con ella y movela de etapa a medida que avanzás.
        </EmptyState>
      ) : (
        <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory items-start gap-3 overflow-x-auto px-4 pb-4 lg:mx-0 lg:px-0">
          {STAGE_ORDER.map((stage) => {
            const items = filtered.filter((p) => p.stage === stage);
            return (
              <section key={stage} aria-label={STAGE_LABELS[stage].label} className="w-[82vw] max-w-[320px] shrink-0 snap-start rounded-xl bg-bg/40 sm:w-[300px]">
                <h2 className="sticky top-0 flex items-center gap-2 px-1 pb-2 text-sm font-semibold">
                  <span className={cn("size-2.5 rounded-full", STAGE_LABELS[stage].dot)} />
                  {STAGE_LABELS[stage].label}
                  <span className="rounded-full bg-surface-2 px-2 text-xs tabular-nums text-muted">{items.length}</span>
                </h2>
                <div className="space-y-2">
                  {items.length === 0 && <p className="rounded-xl border border-dashed border-line p-4 text-center text-sm text-muted">Sin empresas en esta etapa.</p>}
                  {items.map((p) => (
                    <ProspectCard key={p.id} p={p} footer={
                      stage === "won" || stage === "lost" ? undefined :
                      <Button variant="ghost" size="sm" onClick={() => setMoving(p)} className="w-full">Mover a… <Icon name="arrow" size={16} /></Button>} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {moving && <MoveStageSheet prospect={moving} onClose={() => setMoving(null)} />}
      {creating && <ProspectFormSheet onClose={() => setCreating(false)} />}
    </div>
  );
}
