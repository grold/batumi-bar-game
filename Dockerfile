FROM node:22-alpine AS builder
WORKDIR /app/game

COPY game/package.json game/package-lock.json ./
RUN npm ci

COPY game/ ./
ARG APP_VERSION=
ENV APP_VERSION=${APP_VERSION}
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app/game

ENV NODE_ENV=production \
    MP_PORT=5175 \
    CLIAMP_BRIDGE_PORT=5174 \
    ENABLE_CLIAMP=0

RUN chown node:node /app /app/game

COPY --from=builder --chown=node:node /app/game/package.json ./
COPY --from=builder --chown=node:node /app/game/vite.config.js ./
COPY --from=builder --chown=node:node /app/game/multiplayer-server.mjs ./
COPY --from=builder --chown=node:node /app/game/src/mp_social.js ./src/mp_social.js
COPY --from=builder --chown=node:node /app/game/src/progression.js ./src/progression.js
COPY --from=builder --chown=node:node /app/game/src/regulars.js ./src/regulars.js
COPY --from=builder --chown=node:node /app/game/cliamp-stream.mjs ./
COPY --from=builder --chown=node:node /app/game/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/game/dist ./dist
COPY --chown=node:node --chmod=0755 docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

USER node

EXPOSE 5173

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "const r = Number(process.env.MP_PORT || 5175); const mp = Number.isInteger(r) && r > 0 && r <= 65535 ? r : 5175; Promise.all([fetch('http://127.0.0.1:5173/'), fetch('http://127.0.0.1:' + mp + '/api/mp/health')]).then(async (rs) => { if (!rs.every((x) => x.ok)) process.exit(1); const b = await rs[1].json(); if (!b.ok) process.exit(1); }).catch(() => process.exit(1));"

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
