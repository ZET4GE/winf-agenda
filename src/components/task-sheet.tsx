"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createTask, updateTask, deleteTask } from "@/app/actions";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/fields";
import { AREA_LABELS, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from "@/lib/labels";
import { actionError, type Task } from "./types";

const TZ = "America/Argentina/Cordoba";
const DURATIONS = [15, 30, 45, 60, 90, 120, 180];

/** Date -> "yyyy-MM-ddTHH:mm" en la zona de la app (valor de <input type=datetime-local>). */
function toLocalInput(d: Date | string | null | undefined) {
  if (!d) return "";
  const p = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(d));
  return p.replace(" ", "T");
}

function durationOf(task?: Task) {
  if (!task?.scheduledStart || !task.scheduledEnd) return 30;
  const m = Math.round((new Date(task.scheduledEnd).getTime() - new Date(task.scheduledStart).getTime()) / 60_000);
  return m > 0 ? m : 30;
}

export function TaskSheet({ open, onClose, task, defaults }:
  { open: boolean; onClose: () => void; task?: Task; defaults?: { prospectId?: string; area?: string } }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const schedAt = String(f.get("scheduledAt") ?? "");
    const mins = Number(f.get("duration")) || 30;
    // Argentina es UTC-3 todo el año (igual que el resto de la app)
    const startIso = schedAt ? `${schedAt}:00-03:00` : "";
    const endIso = schedAt ? new Date(new Date(startIso).getTime() + mins * 60_000).toISOString() : "";
    const data = {
      scheduledStart: startIso,
      scheduledEnd: endIso,
      title: String(f.get("title")),
      notes: String(f.get("notes") ?? ""),
      area: String(f.get("area")) as Task["area"],
      priority: Number(f.get("priority")),
      status: String(f.get("status")) as Task["status"],
      dueDate: String(f.get("dueDate") ?? ""),
      ...(!task && defaults?.prospectId ? { prospectId: defaults.prospectId } : {}),
    };
    setErr(null);
    start(async () => {
      const r = task ? await updateTask(task.id, data) : await createTask(data);
      const e2 = actionError(r);
      if (e2) { setErr(e2); return; }
      onClose(); router.refresh();
    });
  }
  function remove() {
    if (!task || !confirm("¿Borrar esta tarea? No se puede deshacer.")) return;
    start(async () => {
      const e2 = actionError(await deleteTask(task.id));
      if (e2) { setErr(e2); return; }
      onClose(); router.refresh();
    });
  }

  return (
    <Sheet open={open} onClose={onClose} title={task ? "Editar tarea" : "Nueva tarea"}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="¿Qué hay que hacer?">{(id) => <Input id={id} name="title" required defaultValue={task?.title} placeholder="Ej: Llamar al hotel para coordinar visita" />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Área">{(id) => (
            <Select id={id} name="area" defaultValue={task?.area ?? defaults?.area ?? "comercial"}>
              {Object.entries(AREA_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>)}</Field>
          <Field label="Prioridad">{(id) => (
            <Select id={id} name="priority" defaultValue={task?.priority ?? 2}>
              {Object.entries(TASK_PRIORITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>)}</Field>
          <Field label="Estado">{(id) => (
            <Select id={id} name="status" defaultValue={task?.status ?? "todo"}>
              {Object.entries(TASK_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>)}</Field>
          <Field label="Para cuándo">{(id) => <Input id={id} name="dueDate" type="date" defaultValue={task?.dueDate ?? ""} />}</Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Agendar (opcional)">{(id) => <Input id={id} name="scheduledAt" type="datetime-local" defaultValue={toLocalInput(task?.scheduledStart)} />}</Field>
          <Field label="Duración">{(id) => (
            <Select id={id} name="duration" defaultValue={durationOf(task)}>
              {(DURATIONS.includes(durationOf(task)) ? DURATIONS : [...DURATIONS, durationOf(task)].sort((a, b) => a - b)).map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} h`.replace(".", ",")}</option>)}
            </Select>)}</Field>
        </div>
        <Field label="Notas">{(id) => <Textarea id={id} name="notes" rows={3} defaultValue={task?.notes ?? ""} />}</Field>
        {err && <p role="alert" className="text-sm text-rojo">{err}</p>}
        <div className="flex items-center gap-2">
          {task && <Button variant="danger" onClick={remove} disabled={pending}>Borrar</Button>}
          <Button type="submit" disabled={pending} className="ml-auto">{pending ? "Guardando…" : "Guardar"}</Button>
        </div>
      </form>
    </Sheet>
  );
}
