import Link from "next/link";
import { getAlerts, getToday, getTodayEvents } from "@/db/queries";
import { fmtDate } from "@/lib/dates";
import { Progress } from "@/components/ui/progress";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icons";
import { Card } from "@/components/ui/card";
import { CaptureButton } from "@/components/nav";
import { AlertList } from "@/components/alerts";
import { ProspectActions } from "@/components/prospect-actions";
import { ProspectCard } from "@/components/prospect-card";
import { PageHeader, Section } from "@/components/section";
import { TaskItem, TaskList } from "@/components/task-item";
import type { Task } from "@/components/types";

export const metadata = { title: "Hoy" };

function greeting() {
  const h = Number(new Intl.DateTimeFormat("es-AR", { hour: "numeric", hour12: false, timeZone: "America/Argentina/Cordoba" }).format(new Date()));
  return h < 6 ? "Buenas noches" : h < 13 ? "Buen día" : h < 20 ? "Buenas tardes" : "Buenas noches";
}

export default async function HoyPage() {
  const [today, alerts, events] = await Promise.all([getToday(), getAlerts(), getTodayEvents()]);
  const seen = new Set<string>();
  const top: Task[] = [];
  for (const t of [...today.doing, ...today.dueToday, ...today.overdue]) {
    if (!seen.has(t.id) && top.length < 3) { seen.add(t.id); top.push(t); }
  }
  const overdue = today.overdue.filter((t) => !seen.has(t.id));
  const dueToday = today.dueToday.filter((t) => !seen.has(t.id));
  const behind = today.krs.filter((k) => k.behind);

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader title={`${greeting()}, Williams`} subtitle={fmtDate(today.date, "EEEE d 'de' MMMM")} action={<CaptureButton />} />

      <Section title="Tus 3 prioridades">
        {top.length ? (
          <TaskList>{top.map((t) => <TaskItem key={t.id} task={t} compact />)}</TaskList>
        ) : (
          <EmptyState icon="sun" title="Día despejado">No tenés tareas para hoy. ¿Y si visitás a dos prospectos A?
            {" "}<Link href="/pipeline" className="text-titulo underline underline-offset-2">Ver pipeline</Link></EmptyState>
        )}
      </Section>

      {events.length > 0 && (
        <Section title="Agenda de hoy" count={events.length}>
          <ul className="divide-y divide-filete rounded-xl border border-filete bg-carbono">
            {events.map((e) => (
              <li key={e.id} className="flex min-h-11 items-center gap-3 px-4 py-2 text-[14px]">
                <span className="w-12 shrink-0 font-mono text-[12px] tabular-nums text-tenue">{e.allDay ? "Todo el día" : fmtDate(e.startAt, "HH:mm")}</span>
                <span className="min-w-0 flex-1 truncate text-niebla">{e.title}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {today.inboxNew > 0 && (
        <Link href="/inbox" className="flex min-h-12 items-center gap-3 rounded-xl border border-filete bg-carbono px-4 transition-colors duration-150 hover:border-filete-hover">
          <Icon name="inbox" size={18} className="text-tenue" />
          <span className="flex-1 text-[14px]"><span className="font-mono text-titulo">{today.inboxNew}</span> {today.inboxNew === 1 ? "nota" : "notas"} sin ordenar en tu bandeja</span>
          <Icon name="chevron" size={18} className="text-tenue" />
        </Link>
      )}

      {today.prospectsDue.length > 0 && (
        <Section title="Prospectos con acción hoy" count={today.prospectsDue.length}>
          <div className="grid gap-2 lg:grid-cols-2">
            {today.prospectsDue.map((p) => (
              <ProspectCard key={p.id} p={p} footer={<ProspectActions phone={p.phone} company={p.company} />} />
            ))}
          </div>
        </Section>
      )}

      {overdue.length > 0 && (
        <Section title="Para retomar" tone="warn" count={overdue.length}>
          <TaskList>{overdue.map((t) => <TaskItem key={t.id} task={t} compact />)}</TaskList>
        </Section>
      )}

      {dueToday.length > 0 && (
        <Section title="Para hoy" count={dueToday.length}>
          <TaskList>{dueToday.map((t) => <TaskItem key={t.id} task={t} compact />)}</TaskList>
        </Section>
      )}

      {behind.length > 0 && (
        <Section title="Objetivos atrasados" count={behind.length}>
          <div className="grid gap-2 lg:grid-cols-2">
            {behind.map((k) => (
              <Link key={k.id} href="/objetivos"><Card className="space-y-2.5">
                <p className="text-[14px] font-medium text-titulo">{k.title}</p>
                <Progress value={k.progress} expected={k.expected} behind label={k.title} />
                <p className="font-mono text-[12px] text-tenue tabular-nums">{k.currentValue} de {k.targetValue} {k.unit} · tendrías que ir por el {Math.round(k.expected * 100)}%</p>
              </Card></Link>
            ))}
          </div>
        </Section>
      )}

      {alerts.length > 0 && (
        <Section title="Alertas" count={alerts.length}>
          <AlertList alerts={alerts.slice(0, 8)} />
        </Section>
      )}
    </div>
  );
}
