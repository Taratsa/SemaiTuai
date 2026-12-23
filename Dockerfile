# syntax=docker/dockerfile:1
# One multi-stage build for every service; docker-compose.yml picks a target.
#
#   manifests -> compile -> api | collab | worker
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

# ---- Backend: compiled ahead of time to native binaries (`bun compile`) ----

FROM manifests AS compile
RUN --mount=type=cache,id=bun,target=/root/.bun/install/cache \
  bun install --frozen-lockfile --backend=copyfile
COPY tsconfig.json ./
COPY packages ./packages
COPY apps/api ./apps/api
COPY apps/collab ./apps/collab
COPY apps/worker ./apps/worker
# sharp loads its addon by a computed path, so it is named as an extra entry point;
# the addon then needs libvips beside it (LD_LIBRARY_PATH below).
RUN set -e; \
  addon=$(echo node_modules/.bun/@img+sharp-linux-*/node_modules/@img/sharp-linux-*/lib/*.node); \
  mkdir -p /out/vips; \
  cp node_modules/.bun/@img+sharp-libvips-linux-*/node_modules/@img/sharp-libvips-linux-*/lib/*.so* /out/vips/; \
  bun compile apps/api/src/index.ts "./$addon" --outfile /out/api; \
  bun compile apps/collab/src/index.ts --outfile /out/collab; \
  bun compile apps/worker/src/index.ts "./$addon" --outfile /out/worker; \
  bun compile packages/db/src/migrate.ts --outfile /out/migrate; \
  bun compile packages/auth/src/create-admin.ts --outfile /out/create-admin

FROM debian:trixie-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

FROM runtime AS api
COPY --from=compile /out/vips /usr/local/lib/vips
COPY --from=compile /out/api /out/migrate /out/create-admin /usr/local/bin/
COPY packages/db/drizzle ./drizzle
ENV LD_LIBRARY_PATH=/usr/local/lib/vips \
    MIGRATIONS_DIR=/app/drizzle
EXPOSE 3401
CMD ["api"]

FROM runtime AS collab
COPY --from=compile /out/collab /usr/local/bin/
EXPOSE 3402
CMD ["collab"]

# System tools sit below the dependencies, so a package change does not reinstall them.
FROM runtime AS worker-tools
RUN --mount=type=cache,id=apt,target=/var/cache/apt,sharing=locked \
  apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    ca-certificates \
    fonts-liberation2 \
    pandoc \
    poppler-utils \
    qpdf \
  && rm -rf /var/lib/apt/lists/*

FROM worker-tools AS worker
COPY --from=compile /out/vips /usr/local/lib/vips
COPY --from=compile /out/worker /usr/local/bin/
# Pandoc is a separate process, so its filters have to be real files.
COPY apps/worker/src/*.lua ./filters/
ENV LD_LIBRARY_PATH=/usr/local/lib/vips \
    FILTER_DIR=/app/filters \
    STORAGE_DIR=/data \
    PANDOC_BIN=pandoc
CMD ["worker"]
