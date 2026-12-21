#!/usr/bin/env bash
# Lancé dans le conteneur par scripts/livrer.sh ou infra/mettre-a-jour.sh, depuis le code qu'ils viennent de déposer.
# Usage : installer.sh <version> <dernière Release connue> [si-libre]. Seule une Release plus récente que celle-ci s'installera seule.
# « si-libre » : rien ne redémarre si un envoi WhatsApp est devenu proche pendant la construction. Le code de sortie est alors 75.
set -Eeuo pipefail
version=${1:?version}
derniere=${2:?dernière Release}
mode=${3:-}
arrivee=$(cd "$(dirname "$0")/.." && pwd)
cd "$arrivee/../code"

# Une seule installation à la fois.
exec 9>../verrou
flock 9

# Sur place, et non par échange de dossiers : Caddy garde ainsi le sien. Le .env du serveur n'est jamais remplacé.
# Par contenu : une même taille et une même date ne prouvent pas qu'un fichier n'a pas changé.
remplacer() { rsync -a --checksum --delete --exclude=/.env "$1/" "$2/"; }

mettre_en_ligne() {
  docker compose up --detach --wait --remove-orphans
  docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile
  install -m 644 infra/systemd/* /etc/systemd/system/
  systemctl daemon-reload
  systemctl enable --now happy-new-year-sauvegarde.timer happy-new-year-mise-a-jour.timer
}

images=(happy-new-year-application happy-new-year-expediteur)
remettre_precedente() {
  remplacer ../precedente .
  for image in "${images[@]}"; do docker image tag "$image:precedente" "$image"; done
}
revenir() {
  trap - ERR
  echo "Installation de $version ratée : retour à la version précédente." >&2
  remettre_precedente
  # Rien ne redémarre si l'ancienne version tournait encore.
  mettre_en_ligne
  exit 1
}

# À la toute première livraison, il n'y a rien à quoi revenir.
if docker image inspect "${images[0]}" >/dev/null 2>&1; then
  mkdir -p ../precedente
  remplacer . ../precedente
  for image in "${images[@]}"; do docker image tag "$image" "$image:precedente"; done
  trap revenir ERR
fi

remplacer "$arrivee" .
# Dans l'image : l'administration lit ainsi la version qui tourne vraiment.
printf '{"version":"%s","derniere":"%s","installeeLe":"%s"}\n' \
  "$version" "$derniere" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >application/version.json
docker compose build
if [ "$mode" = si-libre ]; then
  # Demandé à l'ancienne version, qui tourne encore : la nouvelle ne doit pas toucher à la base avant son tour.
  attente=$(docker compose exec -T application node scripts/mettre-a-jour.ts attente) || revenir
  if [ -n "$attente" ]; then
    echo "$version est construite mais attend : $attente."
    remettre_precedente
    exit 75
  fi
fi
mettre_en_ligne
trap - ERR
docker image prune --force >/dev/null
