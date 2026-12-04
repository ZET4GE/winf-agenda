#!/bin/bash
# Backup diario de la base. Guarda 14 días en /var/backups/agenda (dentro del CT).
# El vzdump del CT en Proxmox lo incluye; copialo a otro disco cuando lo tengas.
set -euo pipefail
DIR=/var/backups/agenda
F="$DIR/agenda_$(date +%F).sql.gz"
runuser -u postgres -- pg_dump --no-owner agenda | gzip -9 > "$F.tmp" && mv "$F.tmp" "$F"
chmod 600 "$F"
find "$DIR" -name 'agenda_*.sql.gz' -mtime +14 -delete
echo "backup ok: $F"
