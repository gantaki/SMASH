# The SMASH server (apps/server) for Fly.io: the signaling relay of the online game, and the lobby (ADR 0050).
# Built into one bundled file, so the running image is Node and ~300 KB of JavaScript.

FROM node:22-slim AS build
WORKDIR /app
RUN npm install -g pnpm@10.28.0
# Manifests first, so a code change does not reinstall the dependencies.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/client/package.json apps/client/
COPY packages/content/package.json packages/content/
COPY packages/protocol/package.json packages/protocol/
COPY packages/sim/package.json packages/sim/
RUN pnpm install --frozen-lockfile --filter "@smash/server..."
COPY packages packages
COPY apps/server apps/server
RUN pnpm --filter @smash/server build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=build /app/apps/server/dist/server.mjs ./server.mjs
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
