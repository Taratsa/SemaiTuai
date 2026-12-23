# Repository Guidelines

## Project Overview

Semai Tuai (`@semai-tuai/*`) is an Indonesian-language collaborative book and manuscript platform. Its editor pairs PDF scan pages with a Tiptap Markdown editor. Every signed-in account edits chapter text live; guests submit proposals for review, and contributors propose new books and chapters. The platform also handles PDF page rendering, superadmin-only OCR, EPUB import, reproducible EPUB 3 builds validated by EPUBCheck, and public collection/finished-works/changelog/leaderboard views.

The core model is deliberate: **Yjs is live collaboration state; materialized Markdown revisions are the canonical source of truth**. Builds consume frozen revisions and assets, never Yjs directly. Authentication, `/api`, `/collab`, and the SPA share one origin.

## Architecture & Data Flow

```mermaid
flowchart LR
  Web["apps/web (React SPA)"] -->|/api| API["apps/api (Hono + Better Auth)"]
  Web <-->|/collab WS| Collab["apps/collab (Hocuspocus)"]
  API --> DB[("Postgres 19 / Drizzle on Bun SQL")]
  API --> Redis[("Redis 8 / BullMQ")]
  API --> Storage[("Local STORAGE_DIR")]
  Redis --> Worker["apps/worker"]
  Collab --> DB
  Worker --> DB
  Worker --> Storage
  Worker --> Tools["Pandoc + Lua filters / EPUBCheck"]
```

- **Editing to canonical Markdown:** The browser opens one Y.Doc per chapter (`chapter:<uuid>`) through Tiptap Collaboration and Hocuspocus. Collab loads saved Yjs state or seeds it from the latest Markdown revision. Persistence locks the chapter row, stores Yjs state, converts through the shared codec, and inserts an immutable `chapter_revisions` row only when the SHA-256 hash changes. Materialization failures retain the last good revision. Before history reads, guest reads/comparisons, or builds, the API calls collab `/internal/flush`.
- **Builds:** The API snapshots metadata, ordered chapter revision IDs/content hashes, referenced assets, and cover. The worker verifies exactly those frozen inputs, runs Pandoc `--to epub3` with `epub-filter.lua`, then validates in memory with `epubcheck-standalone`; any validator error fails the build. Valid artifacts store SHA-256, report, and log.
- **PDF, OCR, and import:** Uploaded PDFs stream to local storage and queue `render-pdf`; the worker runs `qpdf`, `pdfinfo`, `pdftotext`, `pdftoppm`, and Sharp. The API aligns scans to Markdown via text shingles or `<!-- source-page: N -->` markers. OCR appends chapters using TurboOCR/PaddleOCR. EPUB import sanitizes and converts content with sandboxed Pandoc, Lua filters, and the shared codec.
- **Proposals and review:** Guest/contributor content is validated through the codec, `checkUntrustedContent`, and book-asset ownership checks. Approval uses an `expectedCurrent` check, an atomic pending-row claim, and collab compare-and-write, restoring `pending` on failure.
- **Auth and visibility:** Better Auth with Drizzle/Postgres provides password login, 2FA, and no public signup. Accounts have one global role: `superadmin`, `editor`, or `contributor` (default). All accounts edit chapter text live; only superadmins/editors make structural changes (chapters, images, publishing, approval, version restore); OCR is superadmin-only. Collab verifies HMAC tokens and periodically reauthorizes active connections. Public visitors see only `publicListed` books; signed-in users see all books. Guest routes use `public-<bookId>` (requires an active `publicContrib` book) or `member-<bookId>` (requires a session). Public views expose display names, never emails or account IDs.

## Key Directories

| Path | Purpose |
| --- | --- |
| `apps/web/` | React 19 + Vite SPA: TanStack Router/Query, pages, editor/scan components, client API helpers. |
| `apps/api/` | Hono REST API and Better Auth mount; route modules, access control, serializers, queue producers, page mapping, collab HTTP client. |
| `apps/collab/` | Hocuspocus/Yjs WebSocket service; authorization, persistence, Markdown materialization, internal flush/apply routes. |
| `apps/worker/` | BullMQ jobs for `render-pdf`, `ocr`, `import-epub`, `build-epub`; subprocess runner, Lua filters, EPUBCheck wrapper. |
| `packages/editor-schema/` | Shared Tiptap extensions, Markdown/Tiptap JSON/Y.Doc codec, untrusted-content checks, character-change counting. |
| `packages/shared/` | Zod request schemas, response contracts, queue names, permissions, page-map and cover utilities. |
| `packages/db/` | Drizzle client (Bun SQL), schema (`src/schema/`), relations (`src/relations.ts`), migration runner, checked-in SQL migrations (`drizzle/<timestamp>_<name>/`). |
| `packages/auth/` | Better Auth configuration and hooks, collab HMAC tokens, Indonesian auth messages, superadmin CLI. |
| `packages/storage/` | Local filesystem storage abstraction under `STORAGE_DIR`, path confinement, atomic writes. |
| `scripts/` | Workspace development launcher (`dev.ts`) and Playwright + axe accessibility audit (`a11y.ts`). |

## Development Commands

Local setup:

```bash
cp .env.example .env   # replace placeholder secrets and Tailscale values; never commit .env
bun install
bun run infra:up       # Postgres 127.0.0.1:55432, Redis 127.0.0.1:56379
bun run db:migrate
bun run dev            # API :3401, collab :3402, web :5273, worker
```

| Task | Command |
| --- | --- |
| Install dependencies | `bun install` |
| Start/stop backing services | `bun run infra:up` / `bun run infra:down` |
| Run all dev services | `bun run dev` |
| Run one dev service | `bun run dev:api`, `dev:collab`, `dev:worker`, or `dev:web` |
| Typecheck workspace | `bun run typecheck` |
| Run all tests | `bun test` (or `bun run test`) |
| Run one test file / filter | `bun test path/to/file.test.ts` / `bun test -t "pattern"` |
| Build web app | `bun run build:web` |
|Accessibility audit (needs a running web app)|`bun run a11y`|
|Verbose backend logs|`LOG_LEVEL=debug` in `.env`|
|CPU-profile the Compose backend|see the header of `docker-compose.profile.yml`|
| Generate/apply DB migrations | `bun run db:generate` / `bun run db:migrate` |
| Build and start production stack | `docker compose up -d --build` |
| Apply production migrations | `docker compose exec api migrate` |
| Create/promote superadmin | `docker compose exec api create-admin <email> ["Name"]`; local: `bun packages/auth/src/create-admin.ts <email> ["Name" \| --reset-2fa]` |

- No lint or format script/configuration exists. Do not claim lint/format checks unless the repository adds them.
- `db:generate` and `db:migrate` load the root `.env`. Always set `DATABASE_URL` locally: the app fallback uses port `5432`, while dev infrastructure uses `55432`.
- `infra:down` runs `docker compose down` for every non-profile service, not only Postgres and Redis.
- `dev:api`, `dev:collab`, and `dev:worker` use `bun --hot`; the root `dev` launcher and root service scripts use `bun --watch`. Host worker jobs require `pandoc`, `pdftoppm`, `pdfinfo`, `pdftotext`, and `qpdf`; `pdftotext` is used even though the README's prerequisite list omits it.

## Code Conventions & Common Patterns

- **Workspace style:** Strict ESM TypeScript, `moduleResolution: Bundler`, and `@semai-tuai/*` workspace imports. Use kebab-case filenames (`save-state.ts`, `page-map.ts`), PascalCase for React pages/components (`.tsx`), and co-located tests named `<source>.test.ts`. Packages export TypeScript source directly; there is no per-package build step.
- **Shared contracts:** Zod request schemas and response interfaces belong in `packages/shared`; API routes convert DB rows through `apps/api/src/serializers.ts`. There is no generated Hono RPC client—the web app uses the typed `apiFetch<T>` wrapper in `apps/web/src/lib/api.ts`.
- **Single codec:** All Markdown ↔ Tiptap JSON ↔ Y.Doc conversion uses `packages/editor-schema`. The collab field is `default`; custom nodes include `SourcePage` and inline `Footnote`. Images use `asset://<uuid>`; external links are allowlisted. Changing Markdown constructs requires coordinated updates to the shared codec, editor surfaces, worker filters, and round-trip tests.
- **API and database:**
  - Add route modules under `apps/api/src/routes/*.ts`; mount them under `/api` from `apps/api/src/index.ts`.
  - Use `HttpError`/`readJson` and authorization helpers such as `requireUser` and `requireBookAccess`. Enforce roles and book/asset ownership on the server; UI redirects are not security boundaries.
  - User-facing API and UI copy is Indonesian; keep it consistent. API errors return `{ error }`; unexpected errors log and return a generic HTTP 500.
  - Use Drizzle with snake_case physical names mapped to camelCase TS fields, UUID primary keys (`defaultRandom()`/`crypto.randomUUID()`), `timestamptz`, and typed JSONB.
  - The database driver is Bun SQL (`drizzle-orm/bun-sql`); there is no `pg`. `db.execute` returns the rows array itself, and the Postgres error code is in `error.cause.errno`. Scripts that exit must `await client.close()`.
  - Drizzle ORM is `1.0.0-rc.6`: relations use `defineRelations` in `packages/db/src/relations.ts`, `db.query` filters are objects, and Better Auth imports `@better-auth/drizzle-adapter/relations-v2`.
  - Use `db.transaction` for multi-step writes and conditional updates/row locks for claims. Schema changes under `packages/db/src/schema/` follow: `bun run db:generate` → review SQL in `packages/db/drizzle/` → `bun run db:migrate`. Startup never auto-migrates.
- **Frontend state and UI:**
  - React 19 with TanStack Router and TanStack Query; no Redux or Zustand. Query owns server data, local state owns UI state; invalidate query keys after mutations and poll only while work is active. Live manuscript content is held in Yjs/Hocuspocus, not the Query cache.
  - Authentication UI uses `authClient.useSession()`. Tailwind v4 CSS-first semantic tokens (`paper`, `surface`, `ink`, `line`, `accent`, `moss`, `amber`), Liberation Sans, JetBrains Mono, and existing Button/Modal/Lucide primitives define the visual language.
  - The workspace uses resizable scan/editor panes on desktop and tabs on mobile. Uploads use `XMLHttpRequest` for progress.
- **Async patterns and composition:** No DI container. Shared modules export singletons or lazy factories (`db`, `client`, `auth`, `getStorage()`, `getMarkdownCodec()`). Environment values are read into config at module import time; restart processes after changing env values.
- **Workers and subprocesses:**
  - BullMQ jobs use deterministic IDs, `attempts: 1`, and worker concurrency 1. Job handlers update persisted status/log/error, rethrow failures, and clean temporary directories in `finally`.
  - All external binaries go through `runCommand` in `apps/worker/src/tools.ts`, using `spawn(command, args)` with argument arrays. Never interpolate values into a shell command. The default timeout is 180 seconds with `SIGKILL`; output capture is capped.
- **Invariants and safety:**
  - Keep Markdown revisions canonical. Do not build from Yjs; preserve hash-based revision deduplication and the last-valid-revision fallback on materialization failure.
  - Preserve frozen builds: exact revision IDs/content hashes, asset ownership checks, export/import Lua filters, Pandoc sandboxing on import, and mandatory EPUBCheck failure handling.
  - Validate untrusted Markdown with the codec and `checkUntrustedContent`; asset ownership must be checked separately. Uploads stay streaming and size-limited; storage keys remain path-confined and writes atomic.
  - Keep collab internal endpoints protected by timing-safe `INTERNAL_SECRET` checks (empty secret rejected), token expiry/signature validation, periodic reauthorization, and read-only, text-free `presence:<uuid>` rooms for guests.
  - Preserve proposal atomicity: `expectedCurrent`, conditional pending claim, collab compare-and-write, and rollback to `pending` on failure.
  - Public views must identify people by display name only, never email or account ID.

## Important Files

| Path | Why it matters |
| --- | --- |
| `README.md` | Primary product rules, roles, guest/editorial flows, local and production setup, tunnel/OCR notes. |
| `package.json`, `tsconfig.base.json`, `tsconfig.json` | Root scripts, pinned toolchain, workspace path aliases, strict compiler settings. |
| `scripts/dev.ts` | Starts all four apps, prefixes output, and kills child processes on signals. |
| `apps/api/src/index.ts`, `apps/api/src/access.ts`, `apps/api/src/queue.ts`, `apps/api/src/collab-client.ts` | API composition, server config, error boundary, access checks, job queue, collab flush/apply client. |
| `apps/api/src/routes/guest.ts`, `routes/builds.ts`, `routes/sources.ts`, `routes/public.ts` | Proposal/review logic, build snapshots, uploads/import, public views. |
| `apps/collab/src/index.ts`, `apps/collab/src/persistence.ts` | Hocuspocus lifecycle, auth/re-auth, internal routes, Yjs persistence and Markdown materialization. |
| `apps/worker/src/index.ts`, `render-pdf.ts`, `build-epub.ts`, `import-epub.ts`, `ocr.ts`, `validate-epub.ts`, `tools.ts` | Job dispatch, pipelines, EPUBCheck warm-up/validation, subprocess runner. |
| `apps/worker/src/epub-filter.lua`, `import-filter.lua` | Mandatory Pandoc filters for untrusted content and asset safety. |
| `apps/web/src/main.tsx`, `apps/web/src/router.tsx` | React providers and route tree. |
| `apps/web/src/pages/BookWorkspacePage.tsx`, `pages/GuestPage.tsx`, `components/EditorPane.tsx` | Workspace, guest draft/editing flows, collaborative editor integration. |
| `apps/web/src/lib/api.ts`, `queries.ts`, `save-state.ts`, `server-draft.ts`, `follow-page.ts` | API client, query keys/polling, flush/save state, draft sync, scan-page following. |
| `packages/editor-schema/src/index.ts`, `char-changes.ts` | Canonical codec/extensions/untrusted-content checks and character-change counting. |
| `packages/shared/src/index.ts`, `permissions.ts` | Shared Zod schemas/contracts, limits, permissions, utilities. |
| `packages/db/src/schema/app.ts`, `auth.ts`, `packages/db/src/migrate.ts`, `packages/db/drizzle/` | Database model, migrations, migration runner. |
| `packages/auth/src/index.ts`, `tokens.ts`, `create-admin.ts` | Better Auth configuration/guards, collab tokens, admin CLI. |
| `packages/storage/src/index.ts` | Local storage interface, path guard, atomic persistence. |
| `Dockerfile`, `docker-compose.yml`, `Caddyfile`, `.env.example` | Production builds, service topology/ports/volumes, same-origin routing, env contract names. |

## Runtime/Tooling Preferences

- **Bun 1.5.0** is the required runtime and package manager, pinned in `packageManager` and the Docker base image. Use `bun`/`bunx`, not npm or pnpm, and keep `bun.lock` authoritative. TypeScript is 7.1.2 (`^7.1.2`, strict) with ESNext modules, Bundler resolution, and Bun types.
- **Workspace wiring:** `apps/*` and `packages/*` are Bun workspaces; shared packages export `./src/*.ts` directly. Adding a workspace package requires adding its `package.json` to the Dockerfile `manifests` stage.
- **Bun-native runtime constraints:** API and collab use `Bun.serve`; collab uses Hocuspocus with the crossws Bun adapter, pong keepalive, `maxPayloadLength`, and graceful `destroy()` shutdown. Use `Bun.file` and `HTMLRewriter` where existing code does. BullMQ must use `ioredis`, not Bun's native Redis adapter.
- **React Compiler:** enabled in `apps/web/vite.config.ts` through `@rolldown/plugin-babel` with `reactCompilerPreset()`. Keep components and hooks compliant with the Rules of React; do not add manual memoization without a measured need.
- **AOT production build:** Docker compiles API, collab, worker, `migrate`, and `create-admin` with `bun compile` into native binaries. Sharp's native addon and libvips libraries are explicitly packaged. The worker needs its Lua filter files on disk via `FILTER_DIR`; do not assume they are embedded in the binary.
- **External tools and validation:** Never introduce Java. EPUBCheck uses the JS package `epubcheck-standalone` and is warmed at worker startup. Local worker execution/host testing needs `pandoc`, `pdftoppm`, `pdfinfo`, `pdftotext`, and `qpdf`; production installs them plus Liberation fonts under Debian.
- **Storage and networking:** Use local filesystem storage under `STORAGE_DIR`; no object storage/S3 is part of the stack. API/worker share the media volume in Compose. Caddy serves the SPA and proxies `/api/*` and `/collab*` on one origin; dev Vite proxies to `127.0.0.1:3401` and `127.0.0.1:3402`. Do not introduce CORS/split origins.
- **Binding and deployment:** Services bind loopback by default; Compose publishes web only on `127.0.0.1` and `${TAILSCALE_IP}` (default port `8480`), and Postgres/Redis only on loopback (`55432`/`56379`). API/collab/worker are internal. Compose requires `TAILSCALE_IP`, `BETTER_AUTH_SECRET`, and `INTERNAL_SECRET`; `.env.example` placeholders must be replaced. Optional Cloudflare Tunnel uses the `tunnel` Compose profile; add any public hostname to trusted origins (`EXTRA_ORIGINS`) or sign-in fails.
- **Configuration drift to remember:** `.env.example` omits several optional/advanced variables (`BIND_HOST`, `APP_URL`, `WEB_PORT`, `COLLAB_TOKEN_SECRET`, `ADMIN_PASSWORD`, `FILTER_DIR`, `MIGRATIONS_DIR`, render/tool tuning). Set `WEB_ORIGIN`, `BETTER_AUTH_URL`, and `TRUSTED_ORIGINS` explicitly because auth's code fallback origin (`5173`) differs from Vite's dev port (`5273`). `.env` is gitignored; never commit or print its secrets.

## Testing & QA

- **Runner:** Bun's built-in `bun:test`, with tests co-located beside implementation (`<source>.test.ts`). Commands: `bun test`, `bun test <file>`, `bun test -t "<name>"`, `bun run typecheck`, and `bun run build:web`. `bun test --coverage` exists in Bun, but there is no coverage script, threshold, reporter config, or CI gate; there is also no linter, formatter, or CI workflow in the repository.
- **Existing suite:** Small and pure/self-contained: shared codec round-trips for Markdown → Tiptap JSON → Y.Doc → Markdown, footnote/untrusted-content checks (`packages/editor-schema/src/index.test.ts`, `notes.test.ts`), character-change counting (`char-changes.test.ts`), spellcheck name rules (`apps/web/src/lib/spellcheck.test.ts`), OCR Markdown normalization/chapter splitting (`apps/worker/src/ocr-markdown.test.ts`), and page-map matching (`apps/api/src/page-map.test.ts`). It does not require Postgres, Redis, browsers, or native worker tools.
- **Not covered automatically:** API routes/auth/roles, guest submission/approval flows, collab authorization/persistence/reconnects, storage, worker pipelines, EPUB build/EPUBCheck fixtures, and all browser UI flows. EPUBCheck validation is a runtime product gate, not an automated test suite. The only browser harness is `bun run a11y` (Playwright + axe-core, accessibility checks only); there are no Cypress or Testing Library tests.
- **Test style for extensions:** Import `test`, `expect`, and optionally `describe` from `bun:test`; keep fixtures inline, deterministic, and isolated with fixed UUIDs. Prefer testing exported pure helpers (`buildPageMap`, OCR cleanup/splitting, `countCharChanges`). Reuse the codec helpers and destroy temporary Y.Docs. Test untrusted content with `checkUntrustedContent(...)` and separately assert asset ownership where relevant.
- **Full-stack/manual checks:** Start Postgres and Redis with `bun run infra:up`; for worker flows install the host tools or run the worker image, and configure OCR endpoints if exercising OCR. Current documented checks are `bun run typecheck` and `bun test`; also run `bun run build:web` when touching web code.
