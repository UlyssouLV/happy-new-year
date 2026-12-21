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
    (cd "$arrivee.tout" && . infra/chemins.sh && mv "${chemins[@]}" ../arrivee-automatique/) &&
    rm -rf "$arrivee.tout" &&
    bash "$arrivee/infra/installer.sh" "$version" "$version" si-libre
}

echo "Installation de $version."
code=0
installer || code=$?
if [ "$code" -eq 75 ]; then exit 0; fi # un envoi est devenu proche : un prochain passage s'en charge
if [ "$code" -ne 0 ]; then
  demander rater "$version"
  exit 1
fi
echo "$version est en ligne."
