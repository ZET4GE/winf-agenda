# Despliegue en Proxmox: agenda.winf.com.ar

Mismo esquema que el panel de contenido (CT 107): un CT sin privilegios, sin SSH ni puertos abiertos, publicado con Cloudflare Tunnel y protegido con Cloudflare Access más el login propio.

| Dato | Valor |
| --- | --- |
| CT | 109 `agenda`, Debian 13, 2 vCPU, 2 GB RAM, 12 GB disco |
| IP | 192.168.120.113 (cambiala en `deploy/crear_lxc.sh` si está ocupada) |
| App | Next.js en 127.0.0.1:3000 (`agenda.service`, usuario `agenda`) |
| Base | Postgres local, solo 127.0.0.1 |
| Secretos | `/etc/agenda/agenda.env` (640, root:agenda). Nunca en el repo |
| Backups | `pg_dump` diario 03:30 en `/var/backups/agenda`, 14 días |

## 1. Crear el CT (una vez)

En la consola del host Proxmox:

```bash
bash crear_lxc.sh      # copiá el archivo deploy/crear_lxc.sh al host primero
```

## 2. Subir e instalar (cada vez que haya cambios)

Desde la PC, en Git Bash, dentro de la carpeta del repo (usa tu alias ssh `pve`):

```bash
bash deploy/desplegar.sh
```

La primera vez instala Node 22, Postgres y cloudflared, crea la base con una contraseña aleatoria, corre migraciones, carga los 57 prospectos y los objetivos iniciales, compila y arranca el servicio.

## 3. Contraseña del panel (una vez)

```bash
pct enter 109
agenda contrasena      # mínimo 12 caracteres; también cierra todas las sesiones
```

## 4. Túnel de Cloudflare (una vez)

1. Cloudflare Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared, nombre `agenda-winf`.
2. Copiá solo el token y dentro del CT corré `cloudflared service install <TOKEN>`.
3. Public hostname: subdominio `agenda`, dominio `winf.com.ar`, servicio `HTTP` → `127.0.0.1:3000`.

## 5. Cloudflare Access (antes de usarlo)

Zero Trust → Access → Applications → Self-hosted, dominio `agenda.winf.com.ar`, política "Allow" solo para tu mail. Quedan dos candados: el código por mail y la contraseña del panel.

## Telegram (opcional)

1. En Telegram hablá con @BotFather → `/newbot` → copiá el token.
2. `pct enter 109` y `agenda telegram`: pegá el token (queda oculto) y dejá el chat id vacío.
3. Mandale cualquier mensaje al bot: responde `Tu chat_id es X`.
4. Volvé a correr `agenda telegram` (Enter en el token) y pegá el chat id. El bot solo responde a ese chat.

El worker (`agenda-worker`, long polling, sin puertos abiertos) manda recordatorios y el resumen diario de las 07:30. Logs: `agenda logs`.

## IA

La IA (clasificar la bandeja, resumen de las 07:30, revisión del domingo 20:00 y `/siguiente`) usa el CLI de Claude Code (`@anthropic-ai/claude-code`, ya viene en las dependencias) con tu suscripción, sin API paga.

1. En tu PC (con Claude Code instalado y tu suscripción activa): `claude setup-token` y copiá el token que imprime.
2. `pct enter 109` y `agenda ia`: pegalo (queda oculto). Se guarda como `CLAUDE_CODE_OAUTH_TOKEN` en `/etc/agenda/agenda.env` y se reinician `agenda` y `agenda-worker`.

Notas:
- **Consume el límite de uso de tu suscripción de Claude** (compartido con el uso normal). Si se agota, la IA avisa y el resumen diario sale sin IA, como antes.
- Sin token no pasa nada: todo funciona sin IA. Alternativa: `ANTHROPIC_API_KEY` en el env usa la API paga (solo si no hay token).
- Los services fijan `HOME=/var/lib/agenda` porque el CLI necesita un HOME escribible.
- Cada llamada queda registrada en la tabla `ai_runs`.

## Google Calendar (opcional)

Sincroniza tu calendario principal hacia "Agenda de hoy" y refleja tareas agendadas y próximas acciones de prospectos en un calendario propio, "WINF Agenda". La sincronización corre en el worker cada 5 minutos, así que `agenda-worker` tiene que estar activo (hoy eso implica tener Telegram configurado).

1. Entrá a https://console.cloud.google.com y creá un proyecto (ej: "WINF Agenda").
2. APIs y servicios → Biblioteca → habilitá **Google Calendar API**.
3. APIs y servicios → Pantalla de consentimiento de OAuth → tipo **External**. Completá nombre y mail, y agregá tu mail como **usuario de prueba**.
4. Después **Publicar la app en producción** (botón "Publish app"). Importante: si queda en modo *Testing*, el refresh token **vence a los 7 días** y la sync se corta. Para uso personal no hace falta verificación: Google va a mostrar la advertencia "app no verificada" al conectar (Avanzado → Ir a WINF Agenda) y se acepta.
5. Credenciales → Crear credenciales → **ID de cliente de OAuth**, tipo **Aplicación web**. En "URI de redireccionamiento autorizados" poné exactamente `https://agenda.winf.com.ar/api/google/callback`. Copiá el client id y el secret.
6. `pct enter 109` y `agenda google`: pegá el client id y el secret (queda oculto). Reinicia web y worker.
7. En la web: **Ajustes → Conectar** y aceptá los permisos.

Notas:
- `instalar.sh` agrega solas `APP_URL=https://agenda.winf.com.ar` y `TOKEN_ENC_KEY` (32 bytes en base64, cifra el refresh token en la base) al env si faltan. **No cambies ni pierdas `TOKEN_ENC_KEY`**: si cambia, hay que reconectar desde Ajustes.
- **Desconectar** (Ajustes) borra el token y los eventos sincronizados; en Google no se borra nada.
- Estado y último error: Ajustes. Corridas en la tabla `job_runs` (`gcal_sync`).

## Administración

```bash
pct enter 109
agenda estado     # servicios + salud
agenda logs       # últimos logs
agenda backup     # backup ahora
agenda ia         # token de Claude para la IA
agenda google     # credenciales de Google Calendar
```

## Respaldo

- **Código:** el repo privado `ZET4GE/winf-agenda` en GitHub.
- **Datos:** `pg_dump` diario dentro del CT, incluido en el vzdump del CT. Cuando sumes el disco nuevo, programá vzdump del CT 109 hacia ese disco (Datacenter → Backup).
- Restaurar: `gunzip -c agenda_FECHA.sql.gz | runuser -u postgres -- psql agenda`.
