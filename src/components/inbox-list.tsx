"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { acceptInboxProposal, discardInbox } from "@/app/actions";
import { describeProposal, readProposal } from "@/lib/ai/proposal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Sheet } from "@/components/ui/sheet";
import { Field, Input, Select, Textarea } from "@/components/ui/fields";
import { convertInboxToTask } from "@/app/actions";
import { AREA_LABELS } from "@/lib/labels";
import { agoLabel } from "./format";
import { actionError, type InboxItem } from "./types";

const proposalOf = (i: InboxItem) => (i.status === "proposed" ? readProposal(i.aiProposal) : null);

const SOURCES: Record<string, string> = { telegram: "Telegram", voice: "Voz", web: "Web" };

function ConvertSheet({ item, onClose }: { item: InboxItem; onClose: () => void }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const text = item.rawText ?? item.transcript ?? "";
  return (
    <Sheet open onClose={onClose} title="Convertir en tarea">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setErr(null);
        start(async () => {
          const e2 = actionError(await convertInboxToTask(item.id, {
            title: String(f.get("title")), notes: String(f.get("notes")), area: String(f.get("area")) as "comercial", dueDate: String(f.get("dueDate")),
          }));
          if (e2) { setErr(e2); return; }
          onClose(); router.refresh();
        });
      }}>
        <Field label="Título de la tarea">{(id) => <Input id={id} name="title" required defaultValue={text.split("\n")[0].slice(0, 120)} />}</Field>
        <Field label="Notas">{(id) => <Textarea id={id} name="notes" rows={3} defaultValue={text.length > 120 || text.includes("\n") ? text : ""} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Área">{(id) => <Select id={id} name="area" defaultValue="comercial">{Object.entries(AREA_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>}</Field>
          <Field label="Para cuándo">{(id) => <Input id={id} name="dueDate" type="date" />}</Field>
        </div>
        {err && <p role="alert" className="text-sm text-rojo">{err}</p>}
        <Button type="submit" disabled={pending} className="w-full">{pending ? "Guardando…" : "Crear tarea"}</Button>
      </form>
    </Sheet>
  );
}

export function InboxList({ items }: { items: InboxItem[] }) {
  const router = useRouter();
  const [converting, setConverting] = useState<InboxItem | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const [, start] = useTransition();
  const visible = items.filter((i) => !gone.includes(i.id));

  if (visible.length === 0) {
    return <EmptyState icon="inbox" title="Bandeja en cero">Todo lo que anotes con el botón (+) aparece acá para ordenarlo después. Por ahora no hay nada pendiente.</EmptyState>;
  }
  return (
    <>
      {err && <p role="alert" className="mb-3 text-sm text-rojo">{err}</p>}
      <ul className="space-y-2">
        {visible.map((i) => (
          <li key={i.id}>
            <Card className="space-y-3">
              <p className="whitespace-pre-line text-[15px] leading-relaxed">{i.rawText ?? i.transcript}</p>
              {proposalOf(i) && <p className="whitespace-pre-line rounded-md bg-obsidiana px-3 py-2 text-[13px] text-niebla"><span className="font-mono text-[12px] text-tenue">IA propone · </span>{describeProposal(proposalOf(i)!)}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{SOURCES[i.source] ?? i.source}</Badge>
                <span className="font-mono text-[12px] text-tenue">{agoLabel(i.createdAt)}</span>
                <div className="ml-auto flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => {
                    setErr(null); setGone((g) => [...g, i.id]);
                    start(async () => {
                      const e2 = actionError(await discardInbox(i.id));
                      if (e2) { setErr(e2); setGone((g) => g.filter((x) => x !== i.id)); }
                      router.refresh();
                    });
                  }}>Descartar</Button>
                  {proposalOf(i) && (
                    <Button size="sm" variant="secondary" onClick={() => {
                      setErr(null); setGone((g) => [...g, i.id]);
                      start(async () => {
                        const e2 = actionError(await acceptInboxProposal(i.id));
                        if (e2) { setErr(e2); setGone((g) => g.filter((x) => x !== i.id)); }
                        router.refresh();
                      });
                    }}>Aceptar</Button>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => setConverting(i)}>Convertir en tarea</Button>
                </div>
              </div>
            </Card>
          </li>
        ))}
      </ul>
      {converting && <ConvertSheet item={converting} onClose={() => setConverting(null)} />}
    </>
  );
}
