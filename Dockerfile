# The SMASH server (apps/server) for Fly.io: the authoritative game server (ADR 0051) and the signaling relay of the
# P2P rooms (ADR 0050). Built into one bundled file; only node-datachannel (WebRTC, a native library) is installed
# beside it, so the running image is Node, ~400 KB of JavaScript and the library.

FROM node:22-slim AS build
WORKDIR /app
RUN npm install -g pnpm@10.28.0
# Manifests first, so a code change does not reinstall the dependencies.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/client/package.json apps/client/
COPY packages/content/package.json packages/content/
COPY packages/netcode/package.json packages/netcode/
COPY packages/protocol/package.json packages/protocol/
COPY packages/sim/package.json packages/sim/
RUN pnpm install --frozen-lockfile --filter "@smash/server..."
COPY packages packages
COPY apps/server apps/server
RUN pnpm --filter @smash/server build
# What the bundle leaves out (esbuild's --external), at the version the server was built and tested with.
RUN node -e "const p = require('./apps/server/package.json'); require('fs').writeFileSync('apps/server/dist/package.json', JSON.stringify({ type: 'module', dependencies: { 'node-datachannel': p.dependencies['node-datachannel'] } }))"

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=build /app/apps/server/dist/package.json /app/apps/server/dist/server.mjs ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
USER node
# 8080: HTTP and WebSockets (the game's rooms, the relay); 3478/udp: the matches' WebRTC data channels.
EXPOSE 8080 3478/udp
CMD ["node", "server.mjs"]
