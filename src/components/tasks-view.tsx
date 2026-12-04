"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";
import { AREA_LABELS, TASK_STATUS_LABELS } from "@/lib/labels";
import { Section } from "./section";
import { TaskItem, TaskList } from "./task-item";
import { TaskSheet } from "./task-sheet";
import type { TaskWithLinks } from "./types";

const GROUPS = ["doing", "todo", "waiting", "done"] as const;

export function TasksView({ tasks }: { tasks: TaskWithLinks[] }) {
  const [area, setArea] = useState<string>("all");
  const [creating, setCreating] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const list = tasks.filter((t) => area === "all" || t.area === area);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <div role="group" aria-label="Filtrar por área" className="no-scrollbar -mx-4 flex flex-1 gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0">
          {[["all", "Todas"], ...Object.entries(AREA_LABELS).map(([k, v]) => [k, v.label])].map(([k, label]) => (
            <button key={k} type="button" aria-pressed={area === k} onClick={() => setArea(k)}
              className={cn("min-h-11 shrink-0 rounded-md px-3 text-[13px] transition-colors duration-150 lg:min-h-8",
                area === k ? "bg-grafito text-titulo" : "text-tenue hover:bg-obsidiana hover:text-niebla")}>
              {label}
            </button>
          ))}
        </div>
        <Button onClick={() => setCreating(true)} className="shrink-0"><Icon name="plus" size={16} /><span className="hidden sm:inline">Nueva tarea</span><span className="sm:hidden">Nueva</span></Button>
      </div>

      {tasks.length === 0 ? (
        <EmptyState icon="list" title="Todavía no hay tareas"
          action={<Button onClick={() => setCreating(true)}>Crear la primera</Button>}>
          Anotá lo próximo que tengas que hacer, aunque sea chico. Las tareas con fecha aparecen en &ldquo;Hoy&rdquo; cuando llega el día.
        </EmptyState>
      ) : list.length === 0 ? (
        <EmptyState icon="check" title="Nada en esta área">Probá con otra área o creá una tarea nueva.</EmptyState>
      ) : (
        GROUPS.map((g) => {
          const items = list.filter((t) => t.status === g);
          if (!items.length) return null;
          if (g === "done" && !showDone) {
            return <Button key={g} variant="ghost" onClick={() => setShowDone(true)} className="w-full">Ver hechas ({items.length})</Button>;
          }
          return (
            <Section key={g} title={TASK_STATUS_LABELS[g].label} count={items.length}>
              <TaskList>{items.map((t) => <TaskItem key={t.id} task={t} />)}</TaskList>
            </Section>
          );
        })
      )}
      {creating && <TaskSheet open onClose={() => setCreating(false)} />}
    </div>
  );
}
