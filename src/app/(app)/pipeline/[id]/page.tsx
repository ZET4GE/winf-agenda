import Link from "next/link";
import { notFound } from "next/navigation";
import { getProspect } from "@/db/queries";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icons";
import { AnchorButton } from "@/components/ui/button";
import { InteractionForm } from "@/components/interaction-form";
import { ProspectActions } from "@/components/prospect-actions";
import { ProspectHeaderActions } from "@/components/prospect-header-actions";
import { PriorityBadge } from "@/components/prospect-card";
import { Section } from "@/components/section";
import { TaskItem, TaskList } from "@/components/task-item";
import { agoLabel, dayOf, fmtDate, isPast, relDay } from "@/components/format";
import { INTERACTION_LABELS, STAGE_LABELS } from "@/lib/labels";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const p = await getProspect((await params).id);
  return { title: p?.company ?? "Prospecto" };
}

function Block({ title, children }: { title: string; children?: string | null }) {
  if (!children) return null;
  return (
    <div>
      <h3 className="text-[12px] font-medium tracking-normal text-tenue">{title}</h3>
      <p className="mt-1 whitespace-pre-line text-[14px] leading-relaxed text-niebla">{children}</p>
    </div>
  );
}

export default async function ProspectPage({ params }: { params: Promise<{ id: string }> }) {
  const p = await getProspect((await params).id);
  if (!p) notFound();
  const day = dayOf(p.nextActionAt);
  const late = isPast(day);
  const web = p.website && /^https?:\/\//i.test(p.website) ? p.website : null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link href="/pipeline" className="inline-flex min-h-11 items-center gap-1 text-[13px] text-tenue transition-colors duration-150 hover:text-titulo"><Icon name="back" size={16} />Pipeline</Link>

      <div>
        <div className="flex items-start gap-3">
          <PriorityBadge p={p.priority} />
          <div className="min-w-0 flex-1">
            <h1 className="text-[28px] leading-tight">{p.company}</h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px] text-tenue">
              <Badge dot={STAGE_LABELS[p.stage].dot}>{STAGE_LABELS[p.stage].label}</Badge>
              <span className="inline-flex items-center gap-1">{[p.city, p.distanceKm != null ? `${p.distanceKm} km` : null].filter(Boolean).join(" · ") || "Sin localidad"}</span>
              {p.industry && <span>{p.industry}</span>}
            </p>
          </div>
        </div>
        <div className="mt-4 space-y-2">
          <ProspectActions phone={p.phone} company={p.company} size="md" />
          {p.phone && <p className="text-center font-mono text-[12px] text-tenue">{p.phone.replace(/^'/, "")}</p>}
          <ProspectHeaderActions prospect={p} />
        </div>
      </div>

      <Card className={late ? "border-ambar/40" : undefined}>
        <h2 className="text-[12px] font-medium tracking-normal text-tenue">Próxima acción</h2>
        {p.nextAction ? (
          <p className="mt-1 text-[14px] text-niebla">{p.nextAction}<span className={late ? "font-mono text-[12px] text-ambar" : "font-mono text-[12px] text-tenue"}> · {late ? "para retomar, " : ""}{relDay(day)} ({fmtDate(day)})</span></p>
        ) : p.stage === "won" || p.stage === "lost" ? (
          <p className="mt-1 text-[13px] text-tenue">Prospecto cerrado.</p>
        ) : (
          <p className="mt-1 text-[13px] text-ambar">Sin próxima acción. Movelo de etapa para definir qué vas a hacer.</p>
        )}
      </Card>

      <Card className="space-y-4">
        <Block title="Necesidad detectada">{p.need}</Block>
        <Block title="Evidencia">{p.evidence}</Block>
        <Block title="Servicio a ofrecer">{p.offer}</Block>
        {!p.need && !p.evidence && !p.offer && <p className="text-sm text-tenue">Todavía no hay datos comerciales. Después de la primera visita, anotá qué necesita.</p>}
        {(web || p.sourceUrl || p.email || p.contactName) && (
          <div className="flex flex-wrap gap-2 border-t border-filete pt-3 text-[13px]">
            {p.contactName && <Badge>Contacto: {p.contactName}</Badge>}
            {p.email && <Badge>{p.email}</Badge>}
            {web && <AnchorButton href={web} target="_blank" rel="noopener noreferrer" variant="ghost" size="sm"><Icon name="globe" size={14} />Sitio web</AnchorButton>}
            {p.sourceUrl && /^https?:\/\//.test(p.sourceUrl) && <AnchorButton href={p.sourceUrl} target="_blank" rel="noopener noreferrer" variant="ghost" size="sm">Ver en Google</AnchorButton>}
          </div>
        )}
      </Card>

      <Section title="Registrar contacto"><InteractionForm prospectId={p.id} /></Section>

      <Section title="Historial" count={p.interactions.length}>
        {p.interactions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-filete p-4 text-[13px] text-tenue">Todavía no hubo contacto. Cuando llames o visites, registralo arriba y queda acá.</p>
        ) : (
          <ol className="space-y-3 border-l border-filete pl-4">
            {p.interactions.map((i) => (
              <li key={i.id} className="relative">
                <span className={`absolute -left-[19px] top-2 size-1.5 rounded-full ${INTERACTION_LABELS[i.kind].dot}`} />
                <p className="font-mono text-[12px] text-tenue">{INTERACTION_LABELS[i.kind].label} · {fmtDate(i.occurredAt, "dd/MM/yyyy HH:mm")} · {agoLabel(i.occurredAt)}</p>
                <p className="text-[14px] text-niebla">{i.summary}</p>
                {i.outcome && <p className="text-[13px] text-tenue">Resultado: {i.outcome}</p>}
              </li>
            ))}
          </ol>
        )}
      </Section>

      {p.tasks.length > 0 && (
        <Section title="Tareas vinculadas" count={p.tasks.length}>
          <TaskList>{p.tasks.map((t) => <TaskItem key={t.id} task={t} compact />)}</TaskList>
        </Section>
      )}
    </div>
  );
}
