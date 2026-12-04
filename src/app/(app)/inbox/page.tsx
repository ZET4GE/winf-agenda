import { listInbox } from "@/db/queries";
import { PageHeader } from "@/components/section";
import { InboxList } from "@/components/inbox-list";

export const metadata = { title: "Bandeja" };

export default async function InboxPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Bandeja" subtitle="Notas sueltas por ordenar: pasalas a tarea o descartalas." />
      <InboxList items={await listInbox()} />
    </div>
  );
}
