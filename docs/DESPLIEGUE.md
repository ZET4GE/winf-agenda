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

## Administración

```bash
pct enter 109
agenda estado     # servicios + salud
agenda logs       # últimos logs
agenda backup     # backup ahora
agenda ia         # token de Claude para la IA
```

## Respaldo

- **Código:** el repo privado `ZET4GE/winf-agenda` en GitHub.
- **Datos:** `pg_dump` diario dentro del CT, incluido en el vzdump del CT. Cuando sumes el disco nuevo, programá vzdump del CT 109 hacia ese disco (Datacenter → Backup).
- Restaurar: `gunzip -c agenda_FECHA.sql.gz | runuser -u postgres -- psql agenda`.
