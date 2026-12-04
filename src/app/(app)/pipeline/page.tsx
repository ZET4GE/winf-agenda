import { listProspects } from "@/db/queries";
import { PageHeader } from "@/components/section";
import { PipelineBoard } from "@/components/pipeline-board";

export const metadata = { title: "Pipeline" };

export default async function PipelinePage() {
  const prospects = await listProspects();
  return (
    <>
      <PageHeader title="Pipeline" subtitle="Deslizá para ver las etapas. Cada empresa tiene que tener un próximo paso." />
      <PipelineBoard prospects={prospects} />
    </>
  );
}
