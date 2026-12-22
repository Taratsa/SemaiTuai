# syntax=docker/dockerfile:1
# One multi-stage build for every service; docker-compose.yml picks a target.
#
#   manifests -> prod-deps -> server -> api | collab | worker
#   manifests -> web-build -> web
#
# Dependencies are installed from the manifests alone, so editing source reuses them.

FROM oven/bun:1.5.0-slim AS base
WORKDIR /app

FROM base AS manifests
COPY package.json bun.lock tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/collab/package.json apps/collab/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/auth/package.json packages/auth/
COPY packages/db/package.json packages/db/
COPY packages/editor-schema/package.json packages/editor-schema/
COPY packages/shared/package.json packages/shared/
COPY packages/storage/package.json packages/storage/

# Runtime dependencies of the three backend services: one layer, shared by their images.
FROM manifests AS prod-deps
RUN --mount=type=cache,id=bun,target=/root/.bun/install/cache \
  bun install --frozen-lockfile --production --backend=copyfile \
    --filter @semai-tuai/api --filter @semai-tuai/collab --filter @semai-tuai/worker

FROM manifests AS web-deps
RUN --mount=type=cache,id=bun,target=/root/.bun/install/cache \
  bun install --frozen-lockfile --backend=copyfile --filter @semai-tuai/web

FROM web-deps AS web-build
COPY packages ./packages
COPY apps/web ./apps/web
RUN bun run --cwd apps/web build

FROM caddy:2-alpine AS web
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=web-build /app/apps/web/dist /srv

# ---- Backend ----

FROM base AS runtime
ENV NODE_ENV=production

FROM runtime AS server
COPY --from=prod-deps /app ./
COPY packages ./packages

FROM server AS api
COPY apps/api ./apps/api
EXPOSE 3401
CMD ["bun", "apps/api/src/index.ts"]

FROM server AS collab
COPY apps/collab ./apps/collab
EXPOSE 3402
CMD ["bun", "apps/collab/src/index.ts"]

# System tools sit below the dependencies, so a package change does not reinstall them.
FROM runtime AS worker-tools
RUN --mount=type=cache,id=apt,target=/var/cache/apt,sharing=locked \
  apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    ca-certificates \
    pandoc \
    poppler-utils \
    qpdf \
  && rm -rf /var/lib/apt/lists/*

FROM worker-tools AS worker
ENV STORAGE_DIR=/data \
    PANDOC_BIN=pandoc
COPY --from=prod-deps /app ./
COPY packages ./packages
COPY apps/worker ./apps/worker
CMD ["bun", "apps/worker/src/index.ts"]
