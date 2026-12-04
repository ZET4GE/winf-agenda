# WINF Agenda

Herramienta privada para Williams (un solo usuario): agenda, tareas, objetivos con seguimiento, notas rápidas y pipeline de prospectos. Se usa desde el celular y la PC en `https://agenda.winf.com.ar`. Telegram y la IA llegan en fases siguientes.

## Stack

- Next.js 15 (App Router) + TypeScript estricto
- Tailwind CSS v4, componentes propios en `src/components/ui`
- Postgres 16 + Drizzle ORM
- Zod para validar todo input en el servidor
- Deploy: LXC Debian en Proxmox, systemd, Cloudflare Tunnel + Cloudflare Access

## Estructura

```
src/
  app/
    (app)/        pantallas: Hoy, Tareas, Pipeline, Objetivos, Bandeja
    actions.ts    Server Actions (mutaciones)
    login/        acceso con contraseña del panel
    api/health/   chequeo de salud
  components/     UI propia y componentes de dominio
  db/             schema.ts (fuente de verdad), queries, detectores, tests
  lib/            sesión, fechas, etiquetas en español
drizzle/          migraciones SQL
scripts/          seed de prospectos y objetivos, hash de contraseña
deploy/           unidades systemd, backups, scripts de despliegue
docs/             diseño, seguridad, despliegue, arquitectura y manual
```

## Desarrollo local

1. Tené Postgres 16 corriendo y creá una base `agenda`.
2. Copiá `.env.example` a `.env` y completá `DATABASE_URL`, `SESSION_SECRET` (`openssl rand -base64 32`) y `ADMIN_PASSWORD_HASH` (con `npm run hash-password -- "tu-contraseña"`).
3. Instalá dependencias: `npm install`.
4. Aplicá migraciones: `npm run db:migrate`.
5. Cargá datos iniciales (opcional): `npm run db:seed`.
6. Levantá la app: `npm run dev` y abrí `http://localhost:3000`.
7. Tests: `npm test`. Build: `npm run build`.

## Documentación

- [Manual de uso](docs/MANUAL.md): cómo usar cada pantalla y la rutina diaria.
- [Arquitectura](docs/ARQUITECTURA.md): componentes, flujo de datos y decisiones.
- [Diseño UX/UI](docs/DISENO.md): principios, pantallas y sistema visual.
- [Seguridad](docs/SEGURIDAD.md): modelo de amenazas, controles y hallazgos.
- [Despliegue](docs/DESPLIEGUE.md): cómo llevarla al CT 108 en Proxmox.

## Estado por fases

- **F0 (base):** proyecto, esquema de base de datos, sesión y login. Hecha.
- **F1 (web):** Hoy, Tareas, Objetivos con check-in, Pipeline y ficha de prospecto, Bandeja y captura rápida. Hecha.
- **F2 (Telegram):** pendiente. Bot por long polling en un worker aparte.
- **F3 (IA):** pendiente. Clasificación de notas y resúmenes con la API de Claude.
- **F4 (Google Calendar):** pendiente. Sincronización de tareas con agenda.
- **F5 (audio y revisión semanal):** pendiente.
