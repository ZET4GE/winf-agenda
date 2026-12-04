# Despliegue en Proxmox: agenda.winf.com.ar

Mismo esquema que el panel de contenido (CT 107): un CT sin privilegios, sin SSH ni puertos abiertos, publicado con Cloudflare Tunnel y protegido con Cloudflare Access más el login propio.

| Dato | Valor |
| --- | --- |
| CT | 108 `agenda`, Debian 13, 2 vCPU, 2 GB RAM, 12 GB disco |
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
pct enter 108
agenda contrasena      # mínimo 12 caracteres; también cierra todas las sesiones
```

## 4. Túnel de Cloudflare (una vez)

1. Cloudflare Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared, nombre `agenda-winf`.
2. Copiá solo el token y dentro del CT corré `cloudflared service install <TOKEN>`.
3. Public hostname: subdominio `agenda`, dominio `winf.com.ar`, servicio `HTTP` → `127.0.0.1:3000`.

## 5. Cloudflare Access (antes de usarlo)

Zero Trust → Access → Applications → Self-hosted, dominio `agenda.winf.com.ar`, política "Allow" solo para tu mail. Quedan dos candados: el código por mail y la contraseña del panel.

## Administración

```bash
pct enter 108
agenda estado     # servicios + salud
agenda logs       # últimos logs
agenda backup     # backup ahora
```

## Respaldo

- **Código:** el repo privado `ZET4GE/winf-agenda` en GitHub.
- **Datos:** `pg_dump` diario dentro del CT, incluido en el vzdump del CT. Cuando sumes el disco nuevo, programá vzdump del CT 108 hacia ese disco (Datacenter → Backup).
- Restaurar: `gunzip -c agenda_FECHA.sql.gz | runuser -u postgres -- psql agenda`.
