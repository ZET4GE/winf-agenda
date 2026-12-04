#!/bin/bash
# Correr DESDE la PC (Git Bash), en la carpeta del repo. Empaqueta el código, lo sube al CT 108
# y corre instalar.sh. Nunca envía .env, node_modules, .next ni .git.
# Usa el mismo alias ssh "pve" que el panel de contenido.
set -euo pipefail
cd "$(dirname "$0")/.."
T=$(mktemp -d)
git archive --format=tar HEAD | tar -x -C "$T"
tar --owner=0 --group=0 -czf "$T.tgz" -C "$T" .
scp -q "$T.tgz" pve:/tmp/agenda.tgz
ssh pve 'pct push 108 /tmp/agenda.tgz /tmp/agenda.tgz && rm -f /tmp/agenda.tgz && pct exec 108 -- bash -c "rm -rf /tmp/a && mkdir /tmp/a && tar -xzf /tmp/agenda.tgz -C /tmp/a ./deploy/instalar.sh && bash /tmp/a/deploy/instalar.sh"'
rm -rf "$T" "$T.tgz"
