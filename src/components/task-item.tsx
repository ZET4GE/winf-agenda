"use client";
import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setTaskStatus } from "@/app/actions";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";
import { AREA_LABELS } from "@/lib/labels";
import { fmtTime, relDay } from "@/lib/dates";
import { isPast } from "./format";
import { TaskSheet } from "./task-sheet";
import { actionError, type Task, type TaskWithLinks } from "./types";

export function TaskItem({ task, compact }: { task: Task | TaskWithLinks; compact?: boolean }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useOptimistic(task.status === "done");
  const links = task as TaskWithLinks;
  const late = !done && isPast(task.dueDate);

  function toggle() {
    const next = !done;
    setError(null);
    start(async () => {
      setDone(next);
      const err = actionError(await setTaskStatus(task.id, next ? "done" : "todo"));
      if (err) setError(err);
      router.refresh();
    });
  }

  return (
    <>
      <li className={cn("group flex items-stretch transition-colors duration-150 hover:bg-obsidiana", done && "opacity-60")}>
        <button type="button" onClick={toggle} aria-pressed={done} aria-label={done ? `Marcar como pendiente: ${task.title}` : `Marcar como hecha: ${task.title}`}
          className="grid w-11 shrink-0 place-items-center text-tenue">
          <span className={cn("grid size-4 place-items-center rounded-full border transition-colors duration-150", done ? "border-pulso bg-pulso text-vacio" : "border-tenue group-hover:border-niebla")}>
            {done && <Icon name="check" size={11} strokeWidth={3} />}
          </span>
        </button>
        <button type="button" onClick={() => setEditing(true)} className="min-h-12 flex-1 py-2.5 pr-3 text-left">
          <span className={cn("block text-[15px] leading-snug text-niebla lg:text-[14px]", done && "text-tenue line-through")}>{task.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-tenue">
            {(task.dueDate || task.scheduledStart) && (
              <span className={cn("inline-flex items-center gap-1 font-mono", late && "text-ambar")}>
                {late && <span aria-hidden className="size-1.5 rounded-full bg-ambar" />}{late ? "Para retomar · " : ""}{relDay(task.dueDate)}
                {task.scheduledStart && <>{task.dueDate ? " · " : ""}<span className="text-niebla">{fmtTime(task.scheduledStart)}</span></>}
              </span>
            )}
            {!compact && <Badge dot={AREA_LABELS[task.area].dot}>{AREA_LABELS[task.area].label}</Badge>}
            {task.priority === 1 && <Badge dot="bg-rojo">Alta</Badge>}
            {links.prospectCompany && <span className="truncate">{links.prospectCompany}</span>}
            {links.goalTitle && <span className="truncate">{links.goalTitle}</span>}
          </span>
          {error && <span role="alert" className="mt-1 block text-[12px] text-rojo">{error}</span>}
        </button>
      </li>
      {editing && <TaskSheet open onClose={() => setEditing(false)} task={task} />}
    </>
  );
}

export function TaskList({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y divide-filete overflow-hidden rounded-xl border border-filete bg-carbono">{children}</ul>;
}
