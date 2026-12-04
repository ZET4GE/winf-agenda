import { disconnectGoogle } from "@/app/actions";
import { getGoogleStatus } from "@/db/queries";
import { fmtDate } from "@/lib/dates";
import { configProblem } from "@/lib/google/config";
import { AnchorButton, Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader, Section } from "@/components/section";

export const metadata = { title: "Ajustes" };

const MENSAJES: Record<string, string> = {
  ok: "Google Calendar conectado. La primera sincronización corre en el próximo minuto.",
  denegado: "Cancelaste el permiso en Google.",
  state: "La conexión expiró o no era válida. Probá de nuevo.",
  config: "Falta configurar Google en el servidor.",
  token: "Google no aceptó el código. Probá de nuevo.",
  sinrefresh: "Google no entregó el permiso permanente. Revocá el acceso de la app en tu cuenta de Google y reconectá.",
  scope: "Faltó el permiso de Calendar. Aceptá todos los permisos al conectar.",
};

export default async function AjustesPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const [{ google }, st] = await Promise.all([searchParams, getGoogleStatus()]);
  const problem = configProblem();
  const msg = google ? MENSAJES[google] : undefined;

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <PageHeader title="Ajustes" />
      <Section title="Google Calendar">
        <Card className="space-y-4">
          {msg && <p role="status" className={google === "ok" ? "text-[13px] text-pulso" : "text-[13px] text-rojo"}>{msg}</p>}
          <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-[14px]">
            <dt className="text-tenue">Estado</dt>
            <dd className="text-titulo">{st.connected ? "Conectado" : "No conectado"}</dd>
            {st.connected && (<>
              <dt className="text-tenue">Última sync</dt>
              <dd className="font-mono text-[13px] text-niebla">{st.lastSyncedAt ? fmtDate(st.lastSyncedAt, "dd/MM/yyyy HH:mm") : "todavía no"}</dd>
              <dt className="text-tenue">Eventos</dt>
              <dd className="font-mono text-[13px] text-niebla">{st.events}</dd>
            </>)}
            {st.lastError && (<>
              <dt className="text-tenue">Error</dt>
              <dd className="break-words text-[13px] text-rojo">{st.lastError}</dd>
            </>)}
          </dl>
          {!st.connected && problem && <p className="text-[13px] text-ambar">{problem}</p>}
          <div className="flex items-center gap-2">
            {st.connected ? (
              <form action={async () => { "use server"; await disconnectGoogle(); }}>
                <Button type="submit" variant="danger">Desconectar</Button>
              </form>
            ) : (
              // <a> y no <Link>: es un route handler que redirige a Google, no se debe precargar
              <AnchorButton href="/api/google/connect" aria-disabled={Boolean(problem)} className={problem ? "pointer-events-none opacity-50" : undefined}>Conectar</AnchorButton>
            )}
          </div>
          <p className="text-[12px] text-tenue">
            Se sincroniza cada 5 minutos desde el worker. Tus tareas agendadas y las acciones de prospectos aparecen en el calendario “WINF Agenda”.
          </p>
        </Card>
      </Section>
    </div>
  );
}
