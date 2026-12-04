"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkinKeyResult, createGoal, createKeyResult } from "@/app/actions";
import { todayStr } from "@/lib/dates";
import { AREA_LABELS, HORIZON_LABELS } from "@/lib/labels";
import type { Horizon } from "@/db/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Select, Textarea } from "@/components/ui/fields";
import { Icon } from "@/components/ui/icons";
import { Progress } from "@/components/ui/progress";
import { Sheet } from "@/components/ui/sheet";
import { Section } from "./section";
import { fmtDate } from "./format";
import { actionError, type GoalWithKrs, type KrWithPace } from "./types";

const nf = new Intl.NumberFormat("es-AR");

function useAction() {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function run(fn: () => Promise<unknown>, done: () => void) {
    setErr(null);
    start(async () => {
      const e = actionError(await fn());
      if (e) { setErr(e); return; }
      done(); router.refresh();
    });
  }
  return { err, pending, run };
}

function CheckinSheet({ kr, onClose }: { kr: KrWithPace; onClose: () => void }) {
  const { err, pending, run } = useAction();
  return (
    <Sheet open onClose={onClose} title="Check-in">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(() => checkinKeyResult(kr.id, Number(String(f.get("value")).replace(",", ".")), String(f.get("note") ?? "")), onClose);
      }}>
        <p className="text-[15px]">{kr.title}</p>
        <p className="text-sm text-muted">Hoy vas por {nf.format(kr.currentValue)} de {nf.format(kr.targetValue)} {kr.unit}. ¿Cuánto llevás ahora?</p>
        <Field label={`Valor actual${kr.unit ? ` (${kr.unit})` : ""}`}>{(id) => <Input id={id} name="value" type="number" inputMode="decimal" step="any" required defaultValue={kr.currentValue} />}</Field>
        <Field label="Nota (opcional)">{(id) => <Input id={id} name="note" placeholder="Ej: visité 3 negocios" />}</Field>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <Button type="submit" disabled={pending} className="w-full">{pending ? "Guardando…" : "Guardar check-in"}</Button>
      </form>
    </Sheet>
  );
}

function KrSheet({ goal, onClose }: { goal: GoalWithKrs; onClose: () => void }) {
  const { err, pending, run } = useAction();
  return (
    <Sheet open onClose={onClose} title="Nuevo resultado clave">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        run(() => createKeyResult(goal.id, { title: f.title, unit: f.unit, kind: f.kind as "actividad", startValue: f.start, targetValue: f.target, dueDate: f.dueDate } as never), onClose);
      }}>
        <p className="text-sm text-muted">Un resultado clave es un número que te dice si vas bien. Ej: &ldquo;Visitar 20 empresas&rdquo;.</p>
        <Field label="¿Qué vas a medir?">{(id) => <Input id={id} name="title" required placeholder="Visitas a empresas" />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Desde">{(id) => <Input id={id} name="start" type="number" inputMode="decimal" step="any" defaultValue={0} />}</Field>
          <Field label="Meta">{(id) => <Input id={id} name="target" type="number" inputMode="decimal" step="any" required />}</Field>
          <Field label="Unidad">{(id) => <Input id={id} name="unit" placeholder="visitas" />}</Field>
          <Field label="Tipo">{(id) => <Select id={id} name="kind" defaultValue="actividad"><option value="actividad">Actividad</option><option value="resultado">Resultado</option></Select>}</Field>
        </div>
        <Field label="Fecha límite (opcional)">{(id) => <Input id={id} name="dueDate" type="date" />}</Field>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <Button type="submit" disabled={pending} className="w-full">{pending ? "Guardando…" : "Agregar"}</Button>
      </form>
    </Sheet>
  );
}

function GoalSheet({ onClose }: { onClose: () => void }) {
  const { err, pending, run } = useAction();
  const today = todayStr();
  return (
    <Sheet open onClose={onClose} title="Nuevo objetivo">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        run(() => createGoal({ title: f.title, why: f.why, area: f.area as "comercial", horizon: f.horizon as "corto", periodStart: f.periodStart, periodEnd: f.periodEnd }), onClose);
      }}>
        <Field label="¿Qué querés lograr?">{(id) => <Input id={id} name="title" required placeholder="Conseguir 5 clientes nuevos de Starlink" />}</Field>
        <Field label="¿Para qué? (opcional)">{(id) => <Textarea id={id} name="why" rows={2} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Plazo">{(id) => <Select id={id} name="horizon" defaultValue="corto">{Object.entries(HORIZON_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>}</Field>
          <Field label="Área">{(id) => <Select id={id} name="area" defaultValue="comercial">{Object.entries(AREA_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>}</Field>
          <Field label="Desde">{(id) => <Input id={id} name="periodStart" type="date" required defaultValue={today} />}</Field>
          <Field label="Hasta">{(id) => <Input id={id} name="periodEnd" type="date" required />}</Field>
        </div>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <Button type="submit" disabled={pending} className="w-full">{pending ? "Guardando…" : "Crear objetivo"}</Button>
      </form>
    </Sheet>
  );
}

function GoalCard({ goal }: { goal: GoalWithKrs }) {
  const [checkin, setCheckin] = useState<KrWithPace | null>(null);
  const [addKr, setAddKr] = useState(false);
  return (
    <Card className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge className={AREA_LABELS[goal.area].badge + " !border-0"}>{AREA_LABELS[goal.area].label}</Badge>
          <span className="text-xs text-muted">{fmtDate(goal.periodStart)} – {fmtDate(goal.periodEnd)}</span>
        </div>
        <h3 className="mt-1.5 text-lg font-semibold leading-snug">{goal.title}</h3>
        {goal.why && <p className="mt-1 text-sm text-muted">{goal.why}</p>}
      </div>
      {goal.krs.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line p-3 text-sm text-muted">Sin resultados clave. Agregá uno para poder medir el avance.</p>
      ) : (
        <ul className="space-y-4">
          {goal.krs.map((k) => (
            <li key={k.id} className="space-y-2">
              <div className="flex items-start justify-between gap-3">
                <p className="text-[15px] leading-snug">{k.title}</p>
                <Button size="sm" variant="secondary" onClick={() => setCheckin(k)} className="shrink-0"><Icon name="check" size={16} />Check-in</Button>
              </div>
              <Progress value={k.progress} expected={k.expected} behind={k.behind} label={k.title} />
              <p className="flex flex-wrap justify-between gap-x-3 text-xs tabular-nums text-muted">
                <span>{nf.format(k.currentValue)} de {nf.format(k.targetValue)} {k.unit} · {Math.round(k.progress * 100)}%</span>
                <span className={k.behind ? "font-medium text-warn" : ""}>{k.behind ? `Atrasado: tendrías que ir por el ${Math.round(k.expected * 100)}%` : "En ritmo"}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
      <Button variant="ghost" size="sm" onClick={() => setAddKr(true)}><Icon name="plus" size={16} />Resultado clave</Button>
      {checkin && <CheckinSheet kr={checkin} onClose={() => setCheckin(null)} />}
      {addKr && <KrSheet goal={goal} onClose={() => setAddKr(false)} />}
    </Card>
  );
}

export function GoalsView({ goals }: { goals: GoalWithKrs[] }) {
  const [creating, setCreating] = useState(false);
  const active = goals.filter((g) => g.status === "active");
  const horizons: Horizon[] = ["corto", "mediano", "largo"];
  return (
    <div className="space-y-7">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">La marca vertical es dónde tendrías que ir hoy para llegar a tiempo.</p>
        <Button onClick={() => setCreating(true)} className="shrink-0"><Icon name="plus" size={18} />Objetivo</Button>
      </div>
      {active.length === 0 ? (
        <EmptyState icon="target" title="Todavía no tenés objetivos" action={<Button onClick={() => setCreating(true)}>Crear el primero</Button>}>
          Un objetivo es lo que querés lograr. Los resultados clave son los números que te dicen si vas bien. Empezá con uno solo, a corto plazo.
        </EmptyState>
      ) : (
        horizons.map((h) => {
          const items = active.filter((g) => g.horizon === h);
          if (!items.length) return null;
          return (
            <Section key={h} title={HORIZON_LABELS[h].label} count={items.length}>
              <div className="grid gap-3 lg:grid-cols-2">{items.map((g) => <GoalCard key={g.id} goal={g} />)}</div>
            </Section>
          );
        })
      )}
      {creating && <GoalSheet onClose={() => setCreating(false)} />}
    </div>
  );
}
