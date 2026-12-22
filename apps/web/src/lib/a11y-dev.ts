/**
 * Development-only axe-core audit. Vite injects this module through transformIndexHtml only
 * in serve mode, so it and axe-core never enter the production bundle.
 */
import axe from "axe-core";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa", "best-practice"];
const RUN_DELAY_MS = 1000;

let timer = 0;

type AuditWindow = Window & {
  __A11Y_NO_DEV_AUDIT__?: boolean;
  __a11yAuditInstalled__?: boolean;
  runA11yAudit?: () => Promise<void>;
};

async function runA11yAudit(): Promise<void> {
  const results = await axe.run(document, { runOnly: { type: "tag", values: AXE_TAGS } });
  if (results.violations.length === 0) return;
  console.groupCollapsed(`[a11y] ${results.violations.length} axe violation(s) on ${location.pathname}`);
  for (const violation of results.violations) {
    console.warn(`${violation.impact ?? "info"} · ${violation.id} — ${violation.help}`);
    for (const node of violation.nodes) {
      console.warn(`  ${node.target.join(" ")}\n  ${node.html}\n  ${node.failureSummary ?? ""}`);
    }
  }
  console.groupEnd();
}

function installA11yAudit(): void {
  const auditWindow: AuditWindow = window;
  if (auditWindow.__a11yAuditInstalled__ || auditWindow.__A11Y_NO_DEV_AUDIT__) return;
  auditWindow.__a11yAuditInstalled__ = true;

  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      void runA11yAudit().catch((error) => console.warn("[a11y] axe failed to run", error));
    }, RUN_DELAY_MS);
  };

  for (const method of ["pushState", "replaceState"] as const) {
    const original = history[method].bind(history);
    history[method] = ((...args: Parameters<History["pushState"]>) => {
      original(...args);
      schedule();
    }) as History["pushState"];
  }
  window.addEventListener("popstate", schedule);
  auditWindow.runA11yAudit = runA11yAudit;
  schedule();
}

installA11yAudit();
