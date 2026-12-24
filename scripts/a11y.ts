/**
 * Accessibility audit with axe-core in a real browser, driven by Playwright.
 *
 *   bun run a11y                               # public routes only
 *   A11Y_EMAIL=you@example.com A11Y_PASSWORD=... bun run a11y
 *   A11Y_BASE_URL=http://127.0.0.1:8480 bun run a11y --headed
 *
 * Requires the web app (dev server or built stack) to be reachable at A11Y_BASE_URL.
 * Exits non-zero when axe-core reports violations.
 */
import axe, { type AxeResults } from "axe-core";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa", "best-practice"];
const baseUrl = (process.env.A11Y_BASE_URL ?? "http://127.0.0.1:5273").replace(/\/+$/, "");
const email = process.env.A11Y_EMAIL;
const password = process.env.A11Y_PASSWORD;
const headed = process.argv.includes("--headed");
const mobileViewport = { width: 390, height: 844 };
const desktopViewport = { width: 1440, height: 900 };

interface Violation {
  id: string;
  impact: string | null;
  help: string;
  nodes: { target: unknown[]; html: string; failureSummary?: string }[];
}

const audited: { label: string; violations: Violation[] }[] = [];

interface AxeWindow extends Window {
  axe: {
    run: (context: Document, options: { runOnly: { type: "tag"; values: string[] } }) => Promise<Pick<AxeResults, "violations">>;
  };
}

async function runAxe(page: Page): Promise<Violation[]> {
  return page.evaluate(async (tags) => {
    // axe-core is injected into every document by context.addInitScript before page scripts run.
    const axeWindow = window as unknown as AxeWindow;
    const results = await axeWindow.axe.run(document, { runOnly: { type: "tag", values: tags } });
    return results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact ?? null,
      help: violation.help,
      nodes: violation.nodes.map((node) => ({
        target: node.target,
        html: node.html,
        failureSummary: node.failureSummary,
      })),
    }));
  }, TAGS);
}

async function audit(page: Page, label: string): Promise<void> {
  await page.waitForTimeout(350);
  const violations = await runAxe(page);
  audited.push({ label, violations });
  if (violations.length === 0) {
    console.log(`PASS  ${label}`);
    return;
  }
  console.log(`FAIL  ${label} (${page.url()})`);
  for (const violation of violations) {
    console.log(`  [${violation.impact ?? "info"}] ${violation.id}: ${violation.help} — ${violation.nodes.length} node(s)`);
    for (const node of violation.nodes.slice(0, 5)) {
      console.log(`    target: ${node.target.map(String).join(" ")}`);
      console.log(`    html:   ${node.html.slice(0, 220).replace(/\s+/g, " ")}`);
      if (node.failureSummary) console.log(`    why:    ${node.failureSummary.replace(/\s+/g, " ").slice(0, 260)}`);
    }
    if (violation.nodes.length > 5) console.log(`    … ${violation.nodes.length - 5} more node(s)`);
  }
}

async function visit(page: Page, path: string, label: string, selector?: string): Promise<void> {
  await page.goto(`${baseUrl}${path}`, { waitUntil: "domcontentloaded" });
  if (selector) await page.waitForSelector(selector, { state: "visible", timeout: 12_000 }).catch(() => {});
  else await page.waitForSelector("#root main", { state: "attached", timeout: 12_000 }).catch(() => {});
  await page.waitForTimeout(selector ? 500 : 900);
  await audit(page, label);
}

async function openAndAuditDialog(page: Page, opener: Locator, label: string): Promise<void> {
  if ((await opener.count()) === 0) {
    console.log(`SKIP  ${label} (button not available)`);
    return;
  }
  await opener.first().click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(400);
  await audit(page, label);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden", timeout: 3000 }).catch(() => {
    throw new Error(`Escape did not close the "${label}" dialog`);
  });
}

async function findOpenBook(page: Page): Promise<string | null> {
  return page.evaluate(async () => {
    const response = await fetch("/api/public/collection");
    if (!response.ok) return null;
    const data = (await response.json()) as { books: { id: string; openForContributions: boolean; published: boolean }[] };
    return data.books.find((book) => book.openForContributions && book.published)?.id ?? null;
  });
}

async function auditPublic(context: BrowserContext): Promise<void> {
  const page = await context.newPage();

  await visit(page, "/", "Landing page");
  await visit(page, "/login", "Login page");
  await visit(page, "/koleksi", "Collection page");
  await visit(page, "/riwayat", "Changelog page");
  await visit(page, "/peringkat", "Contributor list");
  await visit(page, "/panduan", "Guide page");
  await visit(page, "/halaman-yang-tidak-ada", "Not found page");
  const openBookId = await findOpenBook(page);

  if (openBookId) {
    await page.setViewportSize(desktopViewport);
    await page.goto(`${baseUrl}/guest/public-${openBookId}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2500);
    await audit(page, "Guest editor (desktop)");
    await page.setViewportSize(mobileViewport);
    await page.waitForTimeout(500);
    await audit(page, "Guest editor (mobile)");
    await page.setViewportSize(desktopViewport);
  } else {
    console.log("SKIP  Guest editor (no open public book)");
  }
  await page.close();
}

async function signIn(page: Page): Promise<void> {
  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
  await page.locator('input[name="email"]').fill(email!);
  await page.locator('input[name="password"]').fill(password!);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(`${baseUrl}/`, { timeout: 15_000 });
  await page.waitForSelector("#root main h1", { timeout: 12_000 }).catch(() => {});
  await page.waitForTimeout(1200);
}

async function auditSignedIn(context: BrowserContext): Promise<void> {
  const page = await context.newPage();
  await signIn(page);

  await audit(page, "Dashboard");
  await page.setViewportSize(mobileViewport);
  await page.waitForTimeout(500);
  await audit(page, "Dashboard (mobile)");
  await page.setViewportSize(desktopViewport);

  await visit(page, "/settings", "Settings", "h1");
  await visit(page, "/tinjauan", "Review queue");
  const reviewToggle = page.getByRole("button", { name: "Tinjau" });
  if ((await reviewToggle.count()) > 0) {
    await reviewToggle.first().click();
    await page.waitForTimeout(900);
    await audit(page, "Review queue (submission expanded)");
  }

  const books = await page.evaluate(async () => {
    const response = await fetch("/api/books");
    if (!response.ok) return [];
    const data = (await response.json()) as { books: { id: string; title: string; sourceStatus: string | null }[] };
    return data.books;
  });
  const book = books.find((item) => item.sourceStatus === "ready") ?? books[0];
  if (!book) {
    console.log("SKIP  Workspace and build report (no books)");
    await page.close();
    return;
  }

  await page.goto(`${baseUrl}/books/${book.id}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(4200);
  await audit(page, `Workspace: ${book.title}`);

  await openAndAuditDialog(page, page.getByRole("button", { name: "Buat EPUB" }).first(), "Workspace: EPUB dialog");
  await openAndAuditDialog(page, page.getByRole("button", { name: "Riwayat bab" }), "Workspace: chapter history dialog");
  await openAndAuditDialog(page, page.getByRole("button", { name: "Tambah bab" }).first(), "Workspace: add chapter dialog");
  await openAndAuditDialog(page, page.getByRole("button", { name: /Tamu/ }).first(), "Workspace: guests dialog");
  await openAndAuditDialog(page, page.getByRole("button", { name: "OCR" }).first(), "Workspace: OCR dialog");

  const builds = await page.evaluate(async (bookId) => {
    const response = await fetch(`/api/books/${bookId}/builds`);
    if (!response.ok) return [];
    const data = (await response.json()) as { builds: { id: string; status: string }[] };
    return data.builds;
  }, book.id);
  const build = builds.find((item) => item.status === "succeeded" || item.status === "failed");
  if (build) {
    await page.goto(`${baseUrl}/books/${book.id}/builds/${build.id}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1600);
    await audit(page, "Build report");
    const summary = page.getByText("Log pembuatan", { exact: true });
    if ((await summary.count()) > 0) {
      await summary.first().click();
      await page.waitForTimeout(300);
      await audit(page, "Build report (log open)");
    }
  } else {
    console.log("SKIP  Build report (no finished build)");
  }

  await page.setViewportSize(mobileViewport);
  await page.goto(`${baseUrl}/books/${book.id}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(4200);
  await audit(page, "Workspace (mobile, scan tab)");
  const editorTab = page.getByRole("button", { name: "Naskah" });
  if ((await editorTab.count()) > 0) {
    await editorTab.first().click();
    await page.waitForTimeout(2500);
    await audit(page, "Workspace (mobile, editor tab)");
  }
  await page.close();
}

const browser: Browser = await chromium.launch({ headless: !headed });
try {
  const context = await browser.newContext({ viewport: desktopViewport, locale: "id-ID" });
  // Stops the web app's dev-only axe hook from running alongside this audit.
  await context.addInitScript(() => {
    const auditWindow = window as Window & { __A11Y_NO_DEV_AUDIT__?: boolean };
    auditWindow.__A11Y_NO_DEV_AUDIT__ = true;
  });
  await context.addInitScript({ content: axe.source });

  console.log(`axe-core ${axe.version} · WCAG 2.2 AA + best practices · ${baseUrl}`);
  await auditPublic(context);

  if (email && password) {
    await auditSignedIn(context);
  } else {
    console.log("SKIP  Signed-in routes (set A11Y_EMAIL and A11Y_PASSWORD to include them)");
  }
  await context.close();
} finally {
  await browser.close();
}

const failed = audited.filter((item) => item.violations.length > 0);
const nodeCount = failed.reduce(
  (sum, item) => sum + item.violations.reduce((count, violation) => count + violation.nodes.length, 0),
  0,
);
console.log(`\n${audited.length} screens audited · ${failed.length} with violations · ${nodeCount} violating node(s)`);
if (failed.length > 0) process.exitCode = 1;
