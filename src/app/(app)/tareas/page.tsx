import { listTasks } from "@/db/queries";
import { PageHeader } from "@/components/section";
import { TasksView } from "@/components/tasks-view";

export const metadata = { title: "Tareas" };

export default async function TareasPage() {
  const tasks = await listTasks({ status: ["todo", "doing", "waiting", "done"] });
  const recentDone = tasks.filter((t) => t.status !== "done" || (t.completedAt && Date.now() - +new Date(t.completedAt) < 7 * 864e5));
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Tareas" subtitle="Tocá el círculo para marcar como hecha. Tocá la tarea para editarla." />
      <TasksView tasks={recentDone} />
    </div>
  );
}
