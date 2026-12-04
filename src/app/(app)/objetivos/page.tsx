import { listGoals } from "@/db/queries";
import { PageHeader } from "@/components/section";
import { GoalsView } from "@/components/goals-view";

export const metadata = { title: "Objetivos" };

export default async function ObjetivosPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Objetivos" subtitle="Lo importante, medido con números." />
      <GoalsView goals={await listGoals()} />
    </div>
  );
}
