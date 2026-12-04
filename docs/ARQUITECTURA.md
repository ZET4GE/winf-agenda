# Arquitectura

## Componentes

- **Web (Next.js 15):** la app que usa Williams desde el celular y la PC. Renderiza las pantallas y ejecuta las Server Actions que escriben en la base.
- **Postgres 16:** única base de datos. Esquema en `src/db/schema.ts`, migraciones en `drizzle/`. Escucha solo en localhost.
- **Worker (futuro, fase 2):** proceso Node aparte, en `worker/`, con el bot de Telegram y el scheduler de recordatorios. Todavía no existe.
- **Cloudflare Tunnel:** `cloudflared` dentro del CT hace una conexión saliente y publica `agenda.winf.com.ar` hacia `127.0.0.1:3000`. No hay puertos abiertos.
- **Cloudflare Access:** primera barrera. Solo deja pasar el mail de Williams, con código por mail. Después viene el login propio del panel.

Todo corre en un LXC Debian en Proxmox, con systemd y sin Docker.

## Flujo de datos

1. Williams abre la app. Cloudflare Access le pide el código por mail.
2. El login propio valida la contraseña y entrega una cookie de sesión `httpOnly`.
3. Las pantallas leen con funciones de `src/db/queries.ts` (solo en servidor) y muestran el resultado.
4. Las acciones (crear tarea, registrar interacción, hacer check-in) van por Server Actions en `src/app/actions.ts`. Cada una valida con Zod, escribe en Postgres y revalida la pantalla.
5. Los detectores de atrasos (`src/db/detectors.ts`) son SQL determinístico. La IA, cuando llegue, solo redacta y prioriza.
6. Las notas entran por la captura rápida (y en fases siguientes por Telegram y audio), quedan en `inbox_items` y esperan a ser ordenadas.

En fases siguientes, el worker va a leer y escribir en la misma base, y va a llamar a la API de Claude y a Google Calendar.

## Tablas

| Tabla | Para qué |
|---|---|
| `inbox_items` | Captura cruda de notas (web, Telegram o audio) antes de ordenarlas |
| `goals` | Objetivos con área, horizonte y período |
| `key_results` | Resultados clave medibles de cada objetivo |
| `kr_checkins` | Historial de check-ins de cada resultado clave |
| `prospects` | Empresas del pipeline comercial, con etapa, prioridad y próxima acción |
| `tasks` | Tareas, con estado, fecha, área y vínculos a objetivo, KR o prospecto |
| `interactions` | Registro de llamadas, WhatsApp, visitas, mails y notas de cada prospecto |
| `reminders` | Recordatorios programados para enviar por Telegram o WhatsApp |
| `calendar_events` | Eventos de Google Calendar sincronizados con tareas |
| `gcal_sync_state` | Token de sincronización de cada calendario de Google |
| `oauth_tokens` | Refresh token de Google, cifrado en reposo |
| `ai_runs` | Cada llamada a la API de Claude, con modelo, tokens y costo |
| `job_runs` | Cada ejecución de un job programado, para que sea idempotente y auditable |

## Google Calendar

Código en `src/lib/google/` (fetch directo a la REST v3, sin `googleapis`). OAuth por `/api/google/connect` y `/api/google/callback` (state firmado + cookie con nonce; redirect URI = `APP_URL/api/google/callback`). El refresh token se guarda cifrado con AES-256-GCM (`TOKEN_ENC_KEY`). El worker corre `runGoogleSync()` cada 5 minutos: lee `primary` hacia `calendar_events` (incremental con syncToken, sync completa ante 410) y refleja tareas con `scheduled_start/end` y prospectos con `next_action_at` en el calendario "WINF Agenda". Los eventos usan ids deterministas (`t`/`p` + uuid sin guiones) y `extendedProperties.private`. Si el usuario mueve un evento en Google, se actualizan las fechas; ante cambio en ambos lados gana el `updated` más reciente.

## Decisiones

**Telegram y no WhatsApp en el MVP.** Los mensajes que inicia la app por la API oficial de WhatsApp se cobran. Por eso el MVP usa Telegram para los avisos y la captura. WhatsApp queda solo para los botones de contacto manual (`wa.me`), que no pasan por la API.

**Polling y no webhooks.** El worker consulta a Telegram por long polling. Así no hace falta abrir puertos ni exponer una ruta pública, y el CT sigue sin nada escuchando hacia afuera.

**Cloudflare Tunnel + Access en lugar de puertos abiertos.** Next escucha solo en `127.0.0.1`, el acceso pasa por Cloudflare y el login propio es una segunda barrera. Detalle en `docs/SEGURIDAD.md`.

**Server Actions para mutaciones.** Las escrituras van por Server Actions con validación Zod. Las API routes quedan para salud, OAuth y webhooks.

**Detectores determinísticos.** Lo atrasado o estancado se calcula con SQL y tests, no con IA. La IA redacta y prioriza, pero no decide qué está vencido.
