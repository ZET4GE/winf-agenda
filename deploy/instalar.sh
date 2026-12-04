#!/bin/bash
# Correr DENTRO del CT 109 como root, con /tmp/agenda.tgz ya copiado.
# Se puede repetir: actualiza el código, conserva datos, .env y backups.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
export LANG=C.UTF-8 LC_ALL=C.UTF-8 LANGUAGE=
paso(){ echo; echo ">> $*"; }
paso "1/5 Paquetes"

# 1. Paquetes (una sola vez)
if ! command -v node >/dev/null || ! node -v | grep -q '^v22'; then
  apt-get update -qq
  apt-get install -y -qq curl ca-certificates gnupg postgresql >/dev/null
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
if ! command -v cloudflared >/dev/null; then
  mkdir -p --mode=0755 /usr/share/keyrings
  curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg -o /usr/share/keyrings/cloudflare-main.gpg
  echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" > /etc/apt/sources.list.d/cloudflared.list
  apt-get update -qq && apt-get install -y -qq cloudflared >/dev/null
fi
# Sin servicios entrantes: al CT se entra con `pct enter 109`
systemctl disable --now ssh.service ssh.socket 2>/dev/null || true
systemctl disable --now postfix 2>/dev/null || true

# Postgres: asegurar que exista y esté corriendo un cluster
if ! ls /etc/postgresql/*/main >/dev/null 2>&1; then
  V=$(ls /usr/lib/postgresql | sort -n | tail -1); pg_createcluster "$V" main --start
fi
systemctl enable --now postgresql >/dev/null
paso "2/5 Usuario, carpetas y base"
id agenda >/dev/null 2>&1 || useradd --system --home /var/lib/agenda --shell /usr/sbin/nologin agenda
install -d -o root -g root -m 755 /opt/agenda
install -d -o agenda -g agenda -m 700 /var/lib/agenda
install -d -o root -g agenda -m 750 /etc/agenda
install -d -o agenda -g agenda -m 700 /var/lib/agenda/audio
install -d -o postgres -g postgres -m 700 /var/backups/agenda
if ! runuser -u postgres -- psql -tAc "select 1 from pg_roles where rolname='agenda'" | grep -q 1; then
  DBPASS=$(openssl rand -hex 24)
  runuser -u postgres -- psql -q -c "CREATE ROLE agenda LOGIN PASSWORD '$DBPASS';"
  runuser -u postgres -- psql -q -c "CREATE DATABASE agenda OWNER agenda;"
  {
    echo "DATABASE_URL=postgres://agenda:$DBPASS@127.0.0.1:5432/agenda"
    echo "SESSION_SECRET=$(openssl rand -base64 48 | tr -d '\n')"
    echo "ADMIN_PASSWORD_HASH="
    echo "APP_TZ=America/Argentina/Cordoba"
    echo "NODE_ENV=production"
    echo "PORT=3000"
    echo "HOSTNAME=127.0.0.1"
  } > /etc/agenda/agenda.env
  unset DBPASS
fi
# Variables nuevas para Google Calendar: se agregan solo si faltan (también en instalaciones existentes)
grep -q '^APP_URL=' /etc/agenda/agenda.env || echo "APP_URL=https://agenda.winf.com.ar" >> /etc/agenda/agenda.env
grep -q '^TOKEN_ENC_KEY=.\+' /etc/agenda/agenda.env || { sed -i '/^TOKEN_ENC_KEY=/d' /etc/agenda/agenda.env; echo "TOKEN_ENC_KEY=$(openssl rand -base64 32)" >> /etc/agenda/agenda.env; }
# El hash bcrypt tiene '$': va entre comillas simples (systemd las quita, bash no expande)
sed -i -E "s/^ADMIN_PASSWORD_HASH=([^'].+)$/ADMIN_PASSWORD_HASH='\\1'/" /etc/agenda/agenda.env
chown root:agenda /etc/agenda/agenda.env && chmod 640 /etc/agenda/agenda.env

paso "3/5 Código, dependencias y migraciones"
# 3. Código: build en el CT, se ejecuta como usuario agenda
rm -rf /opt/agenda/app && mkdir -p /opt/agenda/app
tar --no-same-owner -m -xzf /tmp/agenda.tgz -C /opt/agenda/app
cd /opt/agenda/app
npm ci --no-audit --no-fund --loglevel=error
set -a; . /etc/agenda/agenda.env; set +a
npx drizzle-kit migrate
[ -f /var/lib/agenda/.seeded ] || { npx tsx scripts/seed.ts && touch /var/lib/agenda/.seeded; }
# Geocodificar prospectos sin lat/lng (una sola vez; Nominatim, ~1 req/s). Si falla (sin red), se reintenta en la próxima instalación.
if [ ! -f /var/lib/agenda/.geocoded ]; then
  npm run geocode && touch /var/lib/agenda/.geocoded || echo ">> Geocodificación pendiente: se reintenta en la próxima instalación (o corré npm run geocode)"
fi
paso "4/5 Compilando"
npm run build
cp -r public .next/standalone/ 2>/dev/null || true
cp -r .next/static .next/standalone/.next/
chown -R root:root /opt/agenda/app

paso "5/5 Servicios"
# 4. Servicios
install -m 644 deploy/agenda.service /etc/systemd/system/agenda.service
install -m 644 deploy/agenda-worker.service /etc/systemd/system/agenda-worker.service
install -m 755 deploy/backup.sh /usr/local/bin/agenda-backup
install -m 644 deploy/agenda-backup.service /etc/systemd/system/agenda-backup.service
install -m 644 deploy/agenda-backup.timer /etc/systemd/system/agenda-backup.timer
install -m 755 deploy/agenda-cli.sh /usr/local/bin/agenda
ln -sf /usr/local/bin/agenda /usr/sbin/agenda  # el PATH de pct enter no tiene /usr/local/bin
systemctl daemon-reload
systemctl enable --now agenda-backup.timer
systemctl enable agenda.service
systemctl restart agenda.service
# Worker de Telegram: solo si hay token (set -u: TELEGRAM_BOT_TOKEN puede no existir en el env)
if [ -n "${TELEGRAM_BOT_TOKEN:-}" ]; then
  systemctl enable agenda-worker.service
  systemctl restart agenda-worker.service
else
  systemctl disable --now agenda-worker.service 2>/dev/null || true
  echo ">> Telegram sin configurar (corré: agenda telegram)"
fi
sleep 3
systemctl is-active agenda.service
curl -fsS -o /dev/null -w "agenda local: HTTP %{http_code}\n" http://127.0.0.1:3000/api/health || echo "La app no responde: journalctl -u agenda -n 50"
grep -q '^ADMIN_PASSWORD_HASH=.\+' /etc/agenda/agenda.env || echo ">> Falta la contraseña: corré   agenda contrasena"
rm -f /tmp/agenda.tgz
echo ">> Instalación terminada"
