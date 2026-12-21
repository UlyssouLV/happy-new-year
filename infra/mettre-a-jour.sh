#!/usr/bin/env bash
# Lancé dans le conteneur toutes les 5 minutes par happy-new-year-mise-a-jour.timer.
# Installe la dernière Release définitive de GitHub si elle est plus récente et qu'aucun envoi WhatsApp n'est proche.
set -euo pipefail
cd "$(dirname "$0")/.."

# Une livraison à la main est en cours : le prochain passage verra.
flock --nonblock ../verrou true || exit 0

demander() { docker compose run --rm --no-deps -T application node scripts/mettre-a-jour.ts "$@"; }

version=$(demander chercher)
[ -n "$version" ] || exit 0

installer() {
  local arrivee=../arrivee-automatique
  rm -rf "$arrivee" "$arrivee.tout" && mkdir "$arrivee" "$arrivee.tout" &&
    demander telecharger "$version" | tar -xz --no-same-owner --strip-components=1 -C "$arrivee.tout" &&
    # Les mêmes chemins que scripts/livrer.sh.
    (cd "$arrivee.tout" && mv application infra compose.yaml compose.production.yaml "../arrivee-automatique/") &&
    rm -rf "$arrivee.tout" &&
    bash "$arrivee/infra/installer.sh" "$version" "$version"
}

echo "Installation de $version."
if ! installer; then
  demander rater "$version"
  exit 1
fi
echo "$version est en ligne."
