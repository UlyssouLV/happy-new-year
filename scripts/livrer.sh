#!/usr/bin/env bash
# Livre la version présente dans ce dossier. Le serveur est décrit dans .env.livraison, voir infra/README.md.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env.livraison ] || { echo "Il manque .env.livraison, voir infra/README.md." >&2; exit 1; }
. ./.env.livraison
: "${SERVEUR:?}" "${CONTENEUR:?}"

chemins=(application infra compose.yaml compose.production.yaml)
[ -z "$(git status --porcelain -- "${chemins[@]}")" ] || echo "Attention : des changements non commités partent aussi."

# Seulement ce que git connaît ou accepterait : ni .env, ni données, ni node_modules.
git ls-files -z --cached --others --exclude-standard -- "${chemins[@]}" |
  while IFS= read -r -d '' fichier; do
    if [ -e "$fichier" ]; then printf '%s\0' "$fichier"; fi
  done |
  COPYFILE_DISABLE=1 tar --no-xattrs --null -T - -czf - |
  ssh -T "$SERVEUR" "incus exec '$CONTENEUR' -- sh -c '
    rm -rf /opt/happy-new-year/arrivee && mkdir -p /opt/happy-new-year/arrivee &&
    tar -xz --no-same-owner -C /opt/happy-new-year/arrivee &&
    exec bash /opt/happy-new-year/arrivee/infra/installer.sh'"
echo "Version livrée."
