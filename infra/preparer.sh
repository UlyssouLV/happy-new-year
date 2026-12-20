#!/usr/bin/env bash
# Crée et prépare, une fois, le conteneur Incus. À lancer sur l'hôte ; relancé, il ne refait que ce qui manque.
# Usage : preparer.sh <conteneur> <https://domaine>
set -euo pipefail
conteneur=$1
url=$2
sauvegardes=/srv/happy-new-year/sauvegardes

dans() { incus exec "$conteneur" -- "$@" </dev/null; }
appareil() { incus config device list "$conteneur" </dev/null | grep -qx "$1"; }

if ! incus info "$conteneur" >/dev/null 2>&1 </dev/null; then
  # Docker dans Incus demande ces réglages. Les limites protègent les autres projets du serveur.
  incus launch images:ubuntu/26.04 "$conteneur" \
    -c boot.autostart=true \
    -c security.nesting=true \
    -c security.syscalls.intercept.mknod=true \
    -c security.syscalls.intercept.setxattr=true \
    -c limits.cpu=4 \
    -c limits.memory=6GiB </dev/null
fi

# 1000 : l'utilisateur de l'application dans son image.
sudo install -d -m 755 /srv/happy-new-year
sudo install -d -o 1000 -g 1000 -m 700 "$sauvegardes"
appareil sauvegardes ||
  incus config device add "$conteneur" sauvegardes disk source="$sauvegardes" path="$sauvegardes" shift=true </dev/null
# Sur la boucle locale de l'hôte seulement : l'entrée web partagée vient les y chercher.
appareil http ||
  incus config device add "$conteneur" http proxy listen=tcp:127.0.0.1:10081 connect=tcp:127.0.0.1:80 </dev/null
appareil https ||
  incus config device add "$conteneur" https proxy listen=tcp:127.0.0.1:10444 connect=tcp:127.0.0.1:443 </dev/null

dans systemctl is-system-running --wait >/dev/null || true
dans sh -c 'command -v docker rsync >/dev/null && docker compose version >/dev/null 2>&1 || {
  apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -yq docker.io docker-compose-v2 docker-buildx rsync
}'

# Le mot de passe est tiré ici, et n'est écrit nulle part ailleurs.
dans sh -c 'umask 077; mkdir -p /opt/happy-new-year/code && cd /opt/happy-new-year/code && [ -e .env ] || {
  cat > .env <<FIN
COMPOSE_FILE=compose.yaml:compose.production.yaml
ADMIN_MOT_DE_PASSE=$(od -An -N16 -tx1 /dev/urandom | tr -d " \n")
URL_PUBLIQUE=$1
OUVERTURE=2026-12-25T11:00:00+01:00
FIN
}' sh "$url"
echo "Conteneur prêt : $conteneur"
