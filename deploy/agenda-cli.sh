#!/bin/bash
# Administración desde la consola del CT:
#   agenda contrasena   → define o cambia la contraseña (cierra sesiones al reiniciar)
#   agenda estado       → servicios y salud
#   agenda backup       → backup ahora
#   agenda logs         → últimos logs
#   agenda telegram     → configura token y chat id del bot y reinicia el worker
#   agenda ia           → guarda el token de `claude setup-token` (IA con tu suscripción)
#   agenda google       → guarda GOOGLE_CLIENT_ID/SECRET (Google Calendar) y reinicia web y worker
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
  estado) systemctl --no-pager status agenda agenda-worker cloudflared agenda-backup.timer | grep -E "●|Active"; curl -fsS http://127.0.0.1:3000/api/health; echo;;
  backup) /usr/local/bin/agenda-backup;;
  logs) journalctl -u agenda -u agenda-worker -n 80 --no-pager;;
  telegram)
    ENV=/etc/agenda/agenda.env
    read -rsp "Token del bot (@BotFather; Enter = dejar el actual): " TK; echo
    read -rp "Chat id (Enter = dejar el actual / vacío si aún no lo sabés): " CID
    setvar(){ # setvar NOMBRE VALOR → reemplaza o agrega NOMBRE='VALOR'
      case "$2" in *"'"*|*$'\n'*) echo "Valor inválido para $1."; exit 1;; esac
      sed -i "/^$1=/d" "$ENV"; printf "%s='%s'\n" "$1" "$2" >> "$ENV"
    }
    [ -z "$TK" ] || setvar TELEGRAM_BOT_TOKEN "$TK"
    [ -z "$CID" ] || setvar TELEGRAM_ALLOWED_CHAT_ID "$CID"
    unset TK CID
    chown root:agenda "$ENV"; chmod 640 "$ENV"
    grep -q "^TELEGRAM_BOT_TOKEN='.\+'" "$ENV" || { echo "Falta el token."; exit 1; }
    systemctl enable agenda-worker.service >/dev/null 2>&1
    systemctl restart agenda-worker.service && echo "Worker reiniciado."
    grep -q "^TELEGRAM_ALLOWED_CHAT_ID='.\+'" "$ENV" || echo "Mandale un mensaje al bot para ver tu chat_id y volvé a correr: agenda telegram";;
  ia)
    ENV=/etc/agenda/agenda.env
    echo "En tu PC corré: claude setup-token   (copiá el token que imprime)"
    read -rsp "Token de Claude (oculto): " CT; echo
    CT=$(printf '%s' "$CT" | tr -d '[:space:]')
    [ -n "$CT" ] || { echo "Token vacío."; exit 1; }
    case "$CT" in *"'"*) echo "Token inválido."; exit 1;; esac
    sed -i "/^CLAUDE_CODE_OAUTH_TOKEN=/d" "$ENV"; printf "CLAUDE_CODE_OAUTH_TOKEN='%s'\n" "$CT" >> "$ENV"
    unset CT
    chown root:agenda "$ENV"; chmod 640 "$ENV"
    systemctl restart agenda.service
    systemctl is-enabled agenda-worker.service >/dev/null 2>&1 && systemctl restart agenda-worker.service
    echo "Listo: IA activada (usa el límite de tu suscripción de Claude).";;
  google)
    ENV=/etc/agenda/agenda.env
    read -rp "GOOGLE_CLIENT_ID (Enter = dejar el actual): " GID
    read -rsp "GOOGLE_CLIENT_SECRET (oculto; Enter = dejar el actual): " GSEC; echo
    setvar(){ # setvar NOMBRE VALOR → reemplaza o agrega NOMBRE='VALOR'
      case "$2" in *"'"*|*$'\n'*|*[[:space:]]*) echo "Valor inválido para $1."; exit 1;; esac
      sed -i "/^$1=/d" "$ENV"; printf "%s='%s'\n" "$1" "$2" >> "$ENV"
    }
    [ -z "$GID" ] || setvar GOOGLE_CLIENT_ID "$GID"
    [ -z "$GSEC" ] || setvar GOOGLE_CLIENT_SECRET "$GSEC"
    unset GID GSEC
    # APP_URL y TOKEN_ENC_KEY: los crea instalar.sh; por si faltan
    grep -q '^APP_URL=' "$ENV" || echo "APP_URL=https://agenda.winf.com.ar" >> "$ENV"
    grep -q '^TOKEN_ENC_KEY=.\+' "$ENV" || { sed -i '/^TOKEN_ENC_KEY=/d' "$ENV"; echo "TOKEN_ENC_KEY=$(openssl rand -base64 32)" >> "$ENV"; }
    chown root:agenda "$ENV"; chmod 640 "$ENV"
    grep -q "^GOOGLE_CLIENT_ID='.\+'" "$ENV" && grep -q "^GOOGLE_CLIENT_SECRET='.\+'" "$ENV" || { echo "Faltan el client id y/o el secret."; exit 1; }
    systemctl restart agenda.service
    systemctl restart agenda-worker.service
    echo "Listo. Ahora en la web: Ajustes → Conectar.";;
  *) sed -n '2,9p' "$0";;
esac
