"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addDays, format, parseISO } from "date-fns";
import { moveProspectStage } from "@/app/actions";
import { todayStr } from "@/lib/dates";
import { STAGE_LABELS, STAGE_ORDER } from "@/lib/labels";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/fields";
import { actionError, type Prospect } from "./types";

export function MoveStageSheet({ prospect, onClose, initialStage }:
  { prospect: Prospect; onClose: () => void; initialStage?: Prospect["stage"] }) {
  const router = useRouter();
  const idx = STAGE_ORDER.indexOf(prospect.stage);
  const [stage, setStage] = useState<Prospect["stage"]>(initialStage ?? STAGE_ORDER[Math.min(idx + 1, STAGE_ORDER.length - 1)]);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const closing = stage === "won" || stage === "lost";
  const tomorrow = format(addDays(parseISO(todayStr()), 1), "yyyy-MM-dd");

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setErr(null);
    start(async () => {
      const e2 = actionError(await moveProspectStage(prospect.id, stage, String(f.get("action") ?? ""), String(f.get("at") ?? "")));
      if (e2) { setErr(e2); return; }
      onClose(); router.refresh();
    });
  }

  return (
    <Sheet open onClose={onClose} title={`Mover ${prospect.company}`}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nueva etapa">{(id) => (
          <Select id={id} value={stage} onChange={(e) => setStage(e.target.value as Prospect["stage"])}>
            {STAGE_ORDER.map((s) => <option key={s} value={s}>{STAGE_LABELS[s].label}</option>)}
          </Select>)}</Field>
        {closing ? (
          <p className="rounded-md bg-obsidiana p-3 text-[13px] text-tenue">Al cerrar el prospecto no hace falta próxima acción.</p>
        ) : (
          <>
            <p className="text-sm text-tenue">Todo prospecto abierto necesita un próximo paso. ¿Qué vas a hacer y cuándo?</p>
            <Field label="Próxima acción">{(id) => <Input id={id} name="action" required defaultValue="" placeholder="Ej: Visitar con folleto de cámaras" />}</Field>
            <Field label="¿Para cuándo?">{(id) => <Input id={id} name="at" type="date" required defaultValue={tomorrow} min={todayStr()} />}</Field>
          </>
        )}
        {err && <p role="alert" className="text-sm text-rojo">{err}</p>}
        <Button type="submit" disabled={pending} className="w-full">{pending ? "Guardando…" : "Mover"}</Button>
      </form>
    </Sheet>
  );
}
