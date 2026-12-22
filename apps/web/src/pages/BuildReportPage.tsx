import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import type { BuildDetail, EpubMessage } from "@semai-tuai/shared";
import { ArrowLeft, CheckCircle2, Download, LoaderCircle, XCircle } from "lucide-react";
import { Brand } from "../components/Brand";
import { SkipLink } from "../components/SkipLink";
import { apiFetch } from "../lib/api";
import { authClient } from "../lib/auth-client";
import { useDocumentTitle } from "../lib/use-document-title";
import { cn, readErrorMessage } from "../lib/utils";

const SEVERITY: Record<string, { label: string; hint: string; className: string }> = {
  FATAL: { label: "Fatal", hint: "Berkas tidak dapat dibaca", className: "border-red-300 bg-red-50 text-red-800" },
  ERROR: { label: "Galat", hint: "Melanggar spesifikasi; toko buku akan menolak", className: "border-red-200 bg-red-50 text-red-800" },
  WARNING: { label: "Peringatan", hint: "Sebaiknya diperbaiki", className: "border-amber/30 bg-amber-soft text-ink" },
  INFO: { label: "Info", hint: "Catatan saja", className: "border-line bg-paper text-ink-soft" },
  USAGE: { label: "Saran", hint: "Catatan gaya", className: "border-line bg-paper text-ink-soft" },
};

function Message({ item }: { item: EpubMessage }) {
  const severity = SEVERITY[item.severity] ?? SEVERITY.INFO!;
  return (
    <li className={cn("rounded-lg border p-3 text-[0.82rem]", severity.className)}>
      <div className="flex flex-wrap items-center gap-2 font-mono text-[0.7rem]">
        <strong>{severity.label}</strong>
        <span>{item.id}</span>
        <span className="text-muted">{item.path}{item.line > 0 ? `:${item.line}` : ""}{item.column > 0 ? `:${item.column}` : ""}</span>
      </div>
      <p className="mt-1">{item.message}</p>
      {item.suggestion ? <p className="mt-1 text-muted">Saran: {item.suggestion}</p> : null}
    </li>
  );
}

export function BuildReportPage() {
  useDocumentTitle("Laporan EPUBCheck — semai-tuai");
  const { bookId, buildId } = useParams({ from: "/books/$bookId/builds/$buildId" });
  const navigate = useNavigate();
  const { data: session, isPending } = authClient.useSession();
  const query = useQuery({
    queryKey: ["build", buildId],
    queryFn: () => apiFetch<{ build: BuildDetail }>(`/api/builds/${buildId}`),
    enabled: Boolean(session),
    refetchInterval: (state) => (["queued", "running"].includes(state.state.data?.build.status ?? "") ? 3000 : false),
  });

  useEffect(() => {
    if (!isPending && !session) void navigate({ to: "/login", search: { next: `/books/${bookId}/builds/${buildId}` } });
  }, [isPending, session, navigate, bookId, buildId]);

  const build = query.data?.build;
  const report = build?.report ?? null;
  const running = build?.status === "queued" || build?.status === "running";
  const passed = build?.status === "succeeded";
  const counts = Object.entries(SEVERITY).map(([key, value]) => ({ ...value, key, total: report?.messages.filter((item) => item.severity === key).length ?? 0 }));

  return (
    <div className="paper-grain min-h-dvh">
      <SkipLink />
      <header className="mx-auto flex max-w-3xl items-center justify-between px-5 py-5">
        <Brand />
        <Link to="/books/$bookId" params={{ bookId }} className="inline-flex items-center gap-1.5 text-[0.82rem] text-ink-soft hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> Kembali ke buku
        </Link>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-3xl space-y-5 px-5 pb-16">
        <h1 className="font-display text-[2.2rem] font-medium text-ink">Laporan EPUBCheck</h1>
        {query.isError ? <p role="alert" className="text-sm text-red-800">{readErrorMessage(query.error)}</p> : null}
        {!build || running ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> {running ? "EPUB sedang dibuat dan diperiksa…" : "Memuat laporan…"}</p>
        ) : (
          <>
            <div className={cn("flex flex-wrap items-center gap-3 rounded-2xl border p-5", passed ? "border-moss/30 bg-moss-soft" : "border-red-200 bg-red-50")}>
              {passed ? <CheckCircle2 className="h-7 w-7 text-moss" /> : <XCircle className="h-7 w-7 text-red-700" />}
              <div className="mr-auto">
                <div className="font-display text-[1.35rem] font-semibold text-ink">{passed ? "Lolos pemeriksaan" : "Tidak lolos"}</div>
                <div className="text-[0.78rem] text-ink-soft">{report ? `Aturan EPUBCheck ${report.checker} · ${new Date(build.finishedAt ?? build.createdAt).toLocaleString("id-ID")}` : (build.error ?? "")}</div>
              </div>
              {passed ? (
                <a href={`/api/builds/${build.id}/download`} className="inline-flex h-10 items-center gap-2 rounded-lg bg-ink px-4 text-sm font-medium text-surface">
                  <Download className="h-4 w-4" /> Unduh EPUB
                </a>
              ) : null}
            </div>
            {report ? (
              <>
                <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {counts.map((item) => (
                    <div key={item.key} title={item.hint} className="rounded-lg border border-line bg-surface p-3 text-center">
                      <dt className="text-[0.7rem] text-muted">{item.label}</dt>
                      <dd className="font-display text-[1.6rem] text-ink">{item.total}</dd>
                    </div>
                  ))}
                </dl>
                {report.messages.length === 0 ? (
                  <p className="text-[0.86rem] text-ink-soft">Tidak ada temuan.</p>
                ) : (
                  <ul className="space-y-2">{report.messages.map((item, index) => <Message key={index} item={item} />)}</ul>
                )}
              </>
            ) : (
              <p className="text-[0.84rem] text-muted">Pembuatan ini tidak menyimpan rincian temuan. Buat ulang EPUB untuk melihatnya, atau baca log di bawah.</p>
            )}
            <details className="rounded-lg border border-line bg-surface p-3">
              <summary className="cursor-pointer text-[0.82rem] font-medium text-ink">Log pembuatan</summary>
              <pre tabIndex={0} className="mt-2 max-h-80 overflow-auto font-mono text-[0.7rem] whitespace-pre-wrap text-ink-soft">{build.log}</pre>
            </details>
            <p className="text-[0.78rem] leading-relaxed text-muted">
              EPUBCheck adalah validator resmi W3C yang dipakai toko buku sebagai acuan. Ia tidak menilai aksesibilitas
              secara menyeluruh; untuk itu gunakan <a className="underline" href="https://github.com/daisy/ace" target="_blank" rel="noreferrer">Ace by DAISY</a> pada berkas yang diunduh.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
