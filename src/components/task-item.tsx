"use client";
import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setTaskStatus } from "@/app/actions";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";
import { AREA_LABELS } from "@/lib/labels";
import { relDay, isPast } from "./format";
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
      <li className={cn("flex items-stretch rounded-xl border border-line bg-surface transition-opacity", done && "opacity-60")}>
        <button type="button" onClick={toggle} aria-pressed={done} aria-label={done ? `Marcar como pendiente: ${task.title}` : `Marcar como hecha: ${task.title}`}
          className="grid w-12 shrink-0 place-items-center rounded-l-xl text-muted hover:text-brand">
          <span className={cn("grid size-6 place-items-center rounded-full border-2 transition", done ? "border-brand bg-brand text-brand-ink" : "border-muted")}>
            {done && <Icon name="check" size={16} strokeWidth={3} />}
          </span>
        </button>
        <button type="button" onClick={() => setEditing(true)} className="min-h-14 flex-1 rounded-r-xl py-2.5 pr-3 text-left">
          <span className={cn("block text-[15px] leading-snug", done && "line-through")}>{task.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {task.dueDate && (
              <span className={cn("inline-flex items-center gap-1", late && "font-medium text-warn")}>
                <Icon name="calendar" size={14} />{late ? "Para retomar · " : ""}{relDay(task.dueDate)}
              </span>
            )}
            {!compact && <Badge className="!py-0">{AREA_LABELS[task.area].label}</Badge>}
            {task.priority === 1 && <span className="font-medium text-danger">Alta</span>}
            {links.prospectCompany && <span className="truncate">· {links.prospectCompany}</span>}
            {links.goalTitle && <span className="truncate">· {links.goalTitle}</span>}
          </span>
          {error && <span role="alert" className="mt-1 block text-xs text-danger">{error}</span>}
        </button>
      </li>
      {editing && <TaskSheet open onClose={() => setEditing(false)} task={task} />}
    </>
  );
}

export function TaskList({ children }: { children: React.ReactNode }) {
  return <ul className="space-y-2">{children}</ul>;
}
