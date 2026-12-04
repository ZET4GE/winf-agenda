#!/bin/bash
# Administración desde la consola del CT:
#   agenda contrasena   → define o cambia la contraseña (cierra sesiones al reiniciar)
#   agenda estado       → servicios y salud
#   agenda backup       → backup ahora
#   agenda logs         → últimos logs
set -euo pipefail
case "${1:-}" in
  contrasena)
    read -rsp "Contraseña nueva (mín. 12): " P1; echo
    read -rsp "Repetila: " P2; echo
    [ "$P1" = "$P2" ] || { echo "No coinciden."; exit 1; }
    [ ${#P1} -ge 12 ] || { echo "Mínimo 12 caracteres."; exit 1; }
    H=$(cd /opt/agenda/app && AGENDA_PW="$P1" node -e 'console.log(require("bcryptjs").hashSync(process.env.AGENDA_PW,12))')
    unset P1 P2
    sed -i '/^ADMIN_PASSWORD_HASH=/d' /etc/agenda/agenda.env
    # se rota SESSION_SECRET para cerrar todas las sesiones abiertas
    sed -i "s|^SESSION_SECRET=.*|SESSION_SECRET=$(openssl rand -base64 48 | tr -d '\n')|" /etc/agenda/agenda.env
    printf "ADMIN_PASSWORD_HASH='%s'\n" "$H" >> /etc/agenda/agenda.env
    systemctl restart agenda.service && echo "Listo. Sesiones cerradas.";;
  estado) systemctl --no-pager status agenda cloudflared agenda-backup.timer | grep -E "●|Active"; curl -fsS http://127.0.0.1:3000/api/health; echo;;
  backup) /usr/local/bin/agenda-backup;;
  logs) journalctl -u agenda -n 80 --no-pager;;
  *) sed -n '2,6p' "$0";;
esac
