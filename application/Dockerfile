FROM node:24-slim AS construction
WORKDIR /application
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-slim
# Convertit les vidéos.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /application
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 DOSSIER_DONNEES=/donnees
# Le volume reprend ce propriétaire à sa création : l'application écrit sans être root.
RUN install -d -o node -g node -m 700 /donnees
COPY --from=construction --chown=node:node /application ./
USER node
VOLUME /donnees
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start"]
