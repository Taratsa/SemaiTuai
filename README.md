# semai-tuai

Collaborative PDF → EPUB studio. Upload a scanned PDF, read the page images on the left, edit the
manuscript as live-collaborative Markdown on the right, and build a validated EPUB 3.

```
Browser (React + Tiptap + Yjs)
   ├── /api/*    → Hono + Better Auth      (apps/api)
   └── /collab   → Hocuspocus 4 on Bun      (apps/collab)
                         │
          PostgreSQL ◄───┴───► Redis + BullMQ ──► worker (apps/worker)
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

Bun 1.5 · TypeScript 7 · React 19 + Vite · Tailwind 4 · TanStack Router/Query · Tiptap 3 (Markdown,
Collaboration) · Hocuspocus 4 · Better Auth (organization plugin, roles) · Hono · Drizzle + PostgreSQL ·
BullMQ (ioredis adapter) · poppler/qpdf · Pandoc · EPUBCheck (`epubcheck-standalone`, the official W3C
validator compiled to JavaScript — no Java anywhere).

No object storage: files live on a local volume (`STORAGE_DIR`) and are streamed through the API with
authorization checks.

## Guest editing

Guests need no account or link: on `/koleksi` they open any book marked **open for contributions**, edit a
private copy of a chapter (or propose a new one), and submit it under their name. An owner or admin approves it
in the book's **Tamu** dialog; approval merges it onto the current text.

## Importing an EPUB

**Import EPUB** on the dashboard (owner, admin, editor; up to 100 MB) creates a new book: one chapter per
reading-order document, with metadata and images. Styles, fonts, scripts, and links other than web or mail
are dropped, and footnotes or complex layouts may be simplified. DRM-protected files are refused. An imported
book has no page scans unless you upload a PDF to it.

## Approval and the public collection

Only the superadmin and workspace owners/admins change a book directly. Editors and guests send proposals that
an owner or admin approves; editors' new books stay "pending" until approved. A book can be opened to the public
collection (`/koleksi`, off by default): anyone can then read it and its scans and propose changes under their
name. Account requests: redaksi@taratsa.id.

Publishing is per book and off by default (**Tamu** dialog). *Listed* books appear on `/koleksi` and in the
public change log `/riwayat` with contributors' display names (never emails); *open* books can also be read and
edited by proposal; *completed* moves a book to the finished section.

## Accounts and roles

Sign-up is invite only: a new account needs a pending invitation link and the email it was sent to
(invitations are copy-link, no SMTP). Create the first admin on the server:

```bash
docker compose exec api bun packages/auth/src/create-admin.ts you@example.com "Your Name"
docker compose exec api bun packages/auth/src/create-admin.ts you@example.com --reset-2fa   # lost phone
docker compose exec api bun packages/auth/src/create-admin.ts you@example.com --superadmin
```

| Account role | Can |
| --- | --- |
| superadmin | create accounts (**Pengaturan → Akun**, optionally into a workspace); everything an admin can, and owns every workspace; admins can't change it |
| admin | create workspaces; change account roles, set passwords, disable and enable accounts |
| user | use the workspaces they were invited to |

| Workspace role | Can |
| --- | --- |
| owner, admin | edit and build; invite, change roles, remove members; publishing and approvals |
| editor | **propose** chapter changes, new chapters, new books and imports; build |
| reviewer, viewer | read only, in REST and in the collab socket |

Account admins get no automatic access to other people's workspaces. **Settings** has profile, password,
signed-in devices, and two-factor sign-in (authenticator app plus backup codes).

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
docker compose exec api bun packages/db/src/migrate.ts
```

Caddy (the `web` build target) serves the SPA and proxies `/api` and `/collab` on one origin, so session cookies
cover both HTTP and WebSocket. The web port (default 8480) binds only on `127.0.0.1` and on `TAILSCALE_IP`
(`tailscale ip -4`), so it is reachable at `http://localhost:8480` and `http://<tailscale-ip>:8480`, never on
the LAN. Sign-in is accepted from both; add a MagicDNS name through `EXTRA_ORIGINS` in `.env`. The dev
servers follow the same rule: web on `127.0.0.1:5273` and `TAILSCALE_IP:5273` (set `TRUSTED_ORIGINS` to
match), API and collab on loopback only. Back up the Postgres volume and the `semai-tuai_media` volume.

## Public access (Cloudflare Tunnel)

Set `CLOUDFLARE_TUNNEL_TOKEN` and `COMPOSE_PROFILES=tunnel` in `.env`, then `docker compose up -d`.

1. In Cloudflare Zero Trust, add a public hostname to the tunnel with service `http://web:80`.
2. Add `EXTRA_ORIGINS=https://<that-hostname>` to `.env` and run `docker compose up -d`, or sign-in is rejected.

Anyone on the internet can then reach the sign-up page. Cloudflare also limits request bodies (100 MB on the
Free plan), so upload larger PDFs over Tailscale or localhost. To unpublish, remove `COMPOSE_PROFILES` and run
`docker compose rm -sf tunnel`.

## Checks

```bash
bun run typecheck
bun test
```
