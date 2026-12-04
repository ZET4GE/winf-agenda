"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createProspect } from "@/app/actions";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/fields";
import { actionError } from "./types";

export function ProspectFormSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setErr(null);
    start(async () => {
      const e2 = actionError(await createProspect({
        company: f.company, city: f.city, phone: f.phone, industry: f.industry,
        priority: f.priority as "A" | "B" | "C", need: f.need, nextAction: f.nextAction, nextActionAt: f.nextActionAt,
      }));
      if (e2) { setErr(e2); return; }
      onClose(); router.refresh();
    });
  }
  return (
    <Sheet open onClose={onClose} title="Nuevo prospecto">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Empresa">{(id) => <Input id={id} name="company" required />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Localidad">{(id) => <Input id={id} name="city" defaultValue="Morteros" />}</Field>
          <Field label="Prioridad">{(id) => <Select id={id} name="priority" defaultValue="B"><option>A</option><option>B</option><option>C</option></Select>}</Field>
        </div>
        <Field label="Teléfono">{(id) => <Input id={id} name="phone" type="tel" inputMode="tel" />}</Field>
        <Field label="Rubro">{(id) => <Input id={id} name="industry" placeholder="Hotel, resto-bar, comercio…" />}</Field>
        <Field label="¿Qué necesita?">{(id) => <Textarea id={id} name="need" rows={2} />}</Field>
        <Field label="Próxima acción">{(id) => <Input id={id} name="nextAction" placeholder="Ej: Pasar a conocer al dueño" />}</Field>
        <Field label="¿Para cuándo?">{(id) => <Input id={id} name="nextActionAt" type="date" />}</Field>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <Button type="submit" disabled={pending} className="w-full">{pending ? "Guardando…" : "Guardar prospecto"}</Button>
      </form>
    </Sheet>
  );
}
