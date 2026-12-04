# WINF Agenda — herramienta privada (1 usuario: Williams)

Agenda, tareas, objetivos (corto/mediano/largo plazo), notas rápidas, pipeline comercial de prospectos e IA que hace seguimiento. Se usa desde el celular y la PC en `https://agenda.winf.com.ar`, y por Telegram.

## Stack (no cambiar sin consultar)
- Next.js 15 App Router + TypeScript estricto + Tailwind v4 (sin shadcn: componentes propios en `src/components/ui`)
- Postgres 16 + Drizzle ORM (`src/db/schema.ts` es la fuente de verdad; migraciones en `drizzle/`)
- Worker Node aparte (`worker/`, fase 2): bot de Telegram por long polling + scheduler
- API de Claude (fase 3): Haiku para clasificar notas, Sonnet para resúmenes
- Deploy: LXC Debian en Proxmox, systemd, Cloudflare Tunnel + Cloudflare Access. Sin Docker. Sin puertos abiertos.

## Reglas
- Español en toda la UI; código, tablas y columnas en inglés.
- Zona horaria `America/Argentina/Cordoba`. Fechas dd/MM/yyyy. Montos con `Intl.NumberFormat('es-AR')`.
- Solo modo oscuro. Primario teal `#13B5A6`, secundario dark slate `#1F2A30`. Mobile first.
- Mutaciones con Server Actions (`src/app/actions.ts`); nada de API routes salvo `/api/health`, OAuth y webhooks.
- Todo input se valida con Zod en el servidor.
- Detectores de "atrasado/estancado" = SQL determinístico con tests. La IA solo redacta y prioriza.
- Todo job es idempotente y deja registro en `job_runs`; toda llamada a Claude en `ai_runs`.
- Nunca secretos en el repo. `.env` solo en el servidor (`/etc/agenda/agenda.env`).
- Al terminar cada fase: `npm run build` y `npm test` en verde, y commit.

## Contrato entre capas (los agentes trabajan en paralelo sobre esto)

### Lecturas — `src/db/queries.ts` (server-only, devuelven objetos planos)
- `getToday()` → `{ date, overdue: Task[], dueToday: Task[], doing: Task[], prospectsDue: Prospect[], inboxNew: number, krs: KrWithPace[] }`
- `listTasks(filter?: { status?: TaskStatus[]; area?: Area; q?: string })` → `TaskWithLinks[]` (incluye `goalTitle`, `prospectCompany`)
- `listGoals()` → `GoalWithKrs[]` (cada KR con `progress` 0–1, `expected` 0–1 y `behind: boolean`)
- `listProspects(filter?: { stage?: Stage; priority?: 'A'|'B'|'C'; q?: string })` → `Prospect[]`
- `getProspect(id)` → `Prospect & { interactions: Interaction[]; tasks: Task[] }`
- `listInbox()` → `InboxItem[]` (status new/proposed)
- `getPipelineSummary()` → `{ stage, count, estValue }[]`
- `getAlerts()` → resultado de los detectores (`src/db/detectors.ts`)

### Escrituras — `src/app/actions.ts` (`"use server"`, Zod, `revalidatePath`)
- `quickCapture(text)` → crea `inbox_items` (source `web`)
- `createTask(input)` / `updateTask(id, patch)` / `setTaskStatus(id, status)` / `deleteTask(id)`
- `convertInboxToTask(inboxId, input)` / `discardInbox(inboxId)`
- `createGoal(input)` / `updateGoal(id, patch)` / `createKeyResult(goalId, input)` / `checkinKeyResult(krId, value, note?)`
- `createProspect(input)` / `updateProspect(id, patch)` / `moveProspectStage(id, stage, nextAction, nextActionAt)` (próxima acción obligatoria salvo won/lost)
- `logInteraction(prospectId, { kind, summary, outcome? })` → actualiza `last_contact_at`

### Etiquetas en español (`src/lib/labels.ts`)
Estados de tarea, etapas del pipeline, áreas, horizontes y tipos de interacción con su texto y color.

## Propiedad de archivos (para no pisarse)
- Arquitectura y deploy: `CLAUDE.md`, `docs/ARQUITECTURA.md`, `deploy/`, `src/lib/session.ts`, `src/middleware.ts`, `src/app/login/`
- Base de datos: `src/db/`, `drizzle/`, `scripts/seed.ts`, `src/app/actions.ts`, `src/lib/labels.ts`, tests de detectores
- UX/UI: `docs/DISENO.md`, `src/app/globals.css`, `src/app/layout.tsx`, `src/app/(app)/**`, `src/components/**`
- Seguridad: `docs/SEGURIDAD.md`, `next.config.ts`; revisa todo y propone cambios en los archivos de otros al final
- Documentación: `README.md`, `docs/MANUAL.md`

## Comandos
- `npm run dev` · `npm run build` · `npm test`
- `npm run db:generate` · `npm run db:migrate` · `npm run db:seed`
- `npm run hash-password -- "contraseña"` → valor para `ADMIN_PASSWORD_HASH`
