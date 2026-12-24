# semai-tuai

Collaborative PDF → EPUB studio. Upload a scanned PDF, read the page images on the left, edit the
manuscript as live-collaborative Markdown on the right, and build a validated EPUB 3.

```
Browser (React + Tiptap + Yjs)
   ├── /api/*    → Hono + Better Auth      (apps/api)
   └── /collab   → Hocuspocus 4 on Bun      (apps/collab)
                         │
       PostgreSQL 19 ◄───┴───► Redis 8 + BullMQ ──► worker (apps/worker)
          local disk (STORAGE_DIR): PDFs, page images, figures, EPUBs
```

## Source of truth

Markdown is canonical. Yjs is only the live-editing state.

- Each chapter is one Hocuspocus document named `chapter:<uuid>`.
- On store, the collab server serializes the Yjs document to Markdown and writes an immutable
  `chapter_revisions` row when the content hash changes.
- An EPUB build freezes ordered revision IDs and asset IDs, so builds never read live Yjs state.
- Markdown dialect: CommonMark + GFM tables, `<!-- source-page: N -->` markers, and figures as
  `![alt](asset://<uuid> "caption")`. The codec lives in `packages/editor-schema` and is shared by the
  browser, the collab server, and the worker.

## Stack

Bun 1.5 · TypeScript 7 · React 19 (React Compiler) + Vite · Tailwind 4 · TanStack Router/Query · Tiptap 3
(Markdown, Collaboration) · Hocuspocus 4 · Better Auth (admin and two-factor plugins) · Hono 5 ·
Drizzle ORM 1.0 (release candidate) on Bun SQL + PostgreSQL 19 · Redis 8 + BullMQ (ioredis adapter) ·
poppler/qpdf · Pandoc · EPUBCheck (`epubcheck-standalone`, the official W3C validator compiled to
JavaScript — no Java anywhere). The backend ships as `bun compile` native binaries.

No object storage: files live on a local volume (`STORAGE_DIR`) and are streamed through the API with
authorization checks.

## Guest editing

Guests need no account or link: on `/koleksi` they open any book marked **open for contributions**, edit a
private copy of a chapter (or propose a new one), and submit it under their name. An editor approves it
on **Tinjauan** (`/tinjauan`) or in the book's **Tamu** dialog; approval merges it onto the current text.

## Spelling

**Ejaan** in the editor toolbar checks English or Indonesian, following the book's language. Click an
underlined word to fix it. Capitalised names inside a sentence and all-caps acronyms are not flagged.
Signed-in accounts can add a word to the dictionary, which is shared by every book in that language; guests
use it but cannot change it.

## Importing an EPUB

**Import EPUB** on the dashboard (any account; up to 100 MB) creates a new book: one chapter per
reading-order document, with metadata and images. Styles, fonts, scripts, and links other than web or mail
are dropped, and footnotes or complex layouts may be simplified. DRM-protected files are refused. An imported
book has no page scans unless you upload a PDF to it.

## Approval and the public collection

Every signed-in account edits chapter text live. Guests send proposals that an editor
approves; contributors propose new chapters and books the same way; contributors' new books stay "pending" until approved. Everything waiting is listed on `/tinjauan`. A
book can be opened to the public collection (`/koleksi`, off by default): anyone can then read it and its scans
and propose changes under their name. Account requests: redaksi@taratsa.id.

Publishing is per book and off by default (**Tamu** dialog). *Listed* books appear on `/koleksi` and in the
public change log `/riwayat` with contributors' display names (never emails); *open* books can also be read and
edited by proposal; *completed* moves a book to the completed Ebook page `/hasil-kerja`, where its latest
validated EPUB can be downloaded.

## Accounts and roles

There is no sign-up: the superadmin creates accounts under **Pengaturan → Akun**. Create the superadmin on the
server:

```bash
docker compose exec api create-admin you@example.com "Your Name"
docker compose exec api create-admin you@example.com --reset-2fa   # lost phone
```

Each account has one role, applied to every book. Every signed-in account can read all books and build EPUBs.

| Role | Can |
| --- | --- |
| superadmin | everything an editor can, plus create accounts, change roles, set passwords, disable accounts |
| editor | edit directly, approve or reject proposals, publish |
| contributor | edit chapter text live; **propose** new chapters, new books and imports |

**Settings** also has profile, password, signed-in devices, and two-factor sign-in (authenticator app plus
backup codes).

## Local development

```bash
cp .env.example .env            # then set BETTER_AUTH_SECRET and INTERNAL_SECRET
bun install
bun run infra:up                # Postgres :55432, Redis :56379
bun run db:migrate
bun run dev                     # api :3401, collab :3402, web :5273, worker
```

The worker needs `pdftoppm`, `pdfinfo`, `qpdf`, and `pandoc` on the host (EPUBCheck ships as an npm
dependency). Easiest is to run it from its image:

```bash
docker build --target worker -t semai-tuai-worker:local .
docker run --rm --network host --user "$(id -u):$(id -g)" \
  -v "$PWD/.data/storage:/data" -e STORAGE_DIR=/data \
  -e DATABASE_URL=postgres://semai_tuai:semai_tuai@localhost:55432/semai_tuai \
  -e REDIS_URL=redis://localhost:56379 semai-tuai-worker:local
```

## Production (Docker Compose)

One multi-stage `Dockerfile` builds every service (targets `api`, `collab`, `worker`, `web`). Dependencies are
installed from the manifests alone, so a source change rebuilds in well under a minute. A new workspace package
needs its `package.json` added to the `manifests` stage.

```bash
# .env must define BETTER_AUTH_SECRET and INTERNAL_SECRET (and APP_URL if not http://localhost:8480)
docker compose up -d --build
docker compose exec api migrate
```

Caddy (the `web` build target) serves the SPA and proxies `/api` and `/collab` on one origin, so session cookies
cover both HTTP and WebSocket. The web port (default 8480) binds only on `127.0.0.1` and on `TAILSCALE_IP`
(`tailscale ip -4`), so it is reachable at `http://localhost:8480` and `http://<tailscale-ip>:8480`, never on
the LAN. Sign-in is accepted from both; add a MagicDNS name through `EXTRA_ORIGINS` in `.env`. The dev
servers follow the same rule: web on `127.0.0.1:5273` and `TAILSCALE_IP:5273` (set `TRUSTED_ORIGINS` to
match), API and collab on loopback only. Back up the Postgres volume and the `semai-tuai_media` volume.

The Postgres volume is mounted at `/var/lib/postgresql` (the layout of PostgreSQL 18+ images). A new major
version does not read an older volume: `pg_dump` first, start the new version on an empty volume, restore.

Login and anonymous proposals are checked with Cloudflare Turnstile when `TURNSTILE_SECRET` is set in `.env`.
Also set `TURNSTILE_HOSTNAMES` to the public hostname; sign-in from any address not listed is then refused,
including `localhost` and the Tailscale address. The public site key is in `apps/web/src/components/Turnstile.tsx`.

## Remote OCR and covers

Set `TURBOOCR_URL` and/or `PADDLEOCR_URL` (PaddleOCR serving with `/layout-parsing`) in `.env`, plus the matching
`*_API_KEY` if the server needs a bearer token. Only a superadmin can start OCR, by hand, from the **OCR** button
in the workspace; the result is added as new chapters and existing text is not changed.

The EPUB cover is generated from the book details unless an editor uploads one under **Buat EPUB**.

## Public access (Cloudflare Tunnel)

Set `CLOUDFLARE_TUNNEL_TOKEN` and `COMPOSE_PROFILES=tunnel` in `.env`, then `docker compose up -d`.

1. In Cloudflare Zero Trust, add a public hostname to the tunnel with service `http://web:80`.
2. Add `EXTRA_ORIGINS=https://<that-hostname>` to `.env` and run `docker compose up -d`, or sign-in is rejected.

Anyone on the internet can then reach the sign-in page and the public pages. Cloudflare also limits request
bodies (100 MB on the Free plan), so upload larger PDFs over Tailscale or localhost. To unpublish, remove
`COMPOSE_PROFILES` and run `docker compose rm -sf tunnel`.

## Debugging and profiling

Set `LOG_LEVEL=debug` in `.env` and run `docker compose up -d` to log every API request, collab document event
and worker command (`docker compose logs -f api collab worker`).

To record CPU profiles, see the steps at the top of `docker-compose.profile.yml`.

## Checks

```bash
bun run typecheck
bun test
bun run a11y
```

`bun run a11y` launches Chromium through Playwright and runs axe-core (WCAG 2.2 AA and best practices) over
the public pages and, when `A11Y_EMAIL` and `A11Y_PASSWORD` are set, the signed-in dashboard, settings, review
queue, workspace, dialogs, and build report. Start the web app first (`bun run dev:web`) or point
`A11Y_BASE_URL` at a running stack such as `http://127.0.0.1:8480`. Development builds also audit each
navigation with axe-core and log violations to the browser console; open a dialog and call
`window.runA11yAudit()` to audit it on demand.
