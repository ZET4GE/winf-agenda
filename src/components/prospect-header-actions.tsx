"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { MoveStageSheet } from "./move-stage-sheet";
import { TaskSheet } from "./task-sheet";
import type { Prospect } from "./types";

export function ProspectHeaderActions({ prospect }: { prospect: Prospect }) {
  const [moving, setMoving] = useState(false);
  const [task, setTask] = useState(false);
  return (
    <div className="flex gap-2">
      <Button variant="secondary" onClick={() => setMoving(true)} className="flex-1">Mover de etapa <Icon name="arrow" size={16} /></Button>
      <Button variant="secondary" onClick={() => setTask(true)} className="flex-1"><Icon name="plus" size={16} />Tarea</Button>
      {moving && <MoveStageSheet prospect={prospect} onClose={() => setMoving(false)} />}
      {task && <TaskSheet open onClose={() => setTask(false)} defaults={{ prospectId: prospect.id }} />}
    </div>
  );
}
