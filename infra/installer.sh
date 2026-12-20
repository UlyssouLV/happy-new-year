#!/usr/bin/env bash
# Lancé dans le conteneur par scripts/livrer.sh, qui vient d'y déposer la nouvelle version.
set -euo pipefail
cd /opt/happy-new-year/code
# Sur place, et non par échange de dossiers : Caddy garde ainsi le sien. Le .env du serveur n'est jamais remplacé.
rsync -a --delete --exclude=/.env ../arrivee/ ./

# Une construction ratée s'arrête ici : l'ancienne version continue de tourner.
docker compose build
docker compose up --detach --wait --remove-orphans
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile

install -m 644 infra/systemd/* /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now happy-new-year-sauvegarde.timer
docker image prune --force >/dev/null
