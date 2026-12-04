"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { logInteraction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea, Input } from "@/components/ui/fields";
import { Card } from "@/components/ui/card";
import { INTERACTION_LABELS } from "@/lib/labels";
import { actionError } from "./types";

export function InteractionForm({ prospectId }: { prospectId: string }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setErr(null); setOk(false);
    start(async () => {
      const e2 = actionError(await logInteraction(prospectId, {
        kind: String(f.get("kind")) as "call", summary: String(f.get("summary")), outcome: String(f.get("outcome") ?? ""),
      }));
      if (e2) { setErr(e2); return; }
      form.reset(); setOk(true); router.refresh();
    });
  }
  return (
    <Card>
      <form onSubmit={submit} className="space-y-3">
        <Field label="¿Qué hiciste?">{(id) => (
          <Select id={id} name="kind" defaultValue="visit">
            {Object.entries(INTERACTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>)}</Field>
        <Field label="¿Cómo fue?">{(id) => <Textarea id={id} name="summary" required rows={3} placeholder="Ej: Habló el encargado, le interesa el Wi-Fi para huéspedes" />}</Field>
        <Field label="Resultado (opcional)">{(id) => <Input id={id} name="outcome" placeholder="Ej: Quedó en avisar el lunes" />}</Field>
        {err && <p role="alert" className="text-sm text-rojo">{err}</p>}
        {ok && <p role="status" className="text-sm text-pulso">Registrado.</p>}
        <Button type="submit" disabled={pending} className="w-full">{pending ? "Guardando…" : "Registrar"}</Button>
      </form>
    </Card>
  );
}
