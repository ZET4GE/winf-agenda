#!/bin/bash
# Correr EN el host Proxmox. Crea el CT 109 "agenda" (sin privilegios, sin puertos públicos).
# Idempotente: si el 109 ya existe, no toca nada.
set -euo pipefail
ID=109
IP=192.168.120.113
if pct status $ID >/dev/null 2>&1 || qm status $ID >/dev/null 2>&1; then echo "El ID $ID ya lo usa otro CT o VM; cambialo en ID= y volvé a correr."; exit 1; fi
if ping -c1 -W1 $IP >/dev/null 2>&1; then echo "La IP $IP está en uso. Cambiala arriba y volvé a correr."; exit 1; fi
pct create $ID local:vztmpl/debian-13-standard_13.1-2_amd64.tar.zst \
  --hostname agenda --unprivileged 1 --features nesting=1 \
  --cores 2 --memory 2048 --swap 1024 --rootfs local-lvm:12 \
  --net0 name=eth0,bridge=vmbr0,ip=$IP/24,gw=192.168.120.1,firewall=1 \
  --nameserver 192.168.120.1 --onboot 1 --start 1 \
  --description "WINF Agenda (agenda.winf.com.ar). Solo salida: cloudflared, Telegram, Google, Claude."
echo "CT $ID creado y encendido en $IP."
