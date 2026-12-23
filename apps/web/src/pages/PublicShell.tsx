import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Brand } from "../components/Brand";
import { AccountContact } from "../components/Contact";
import { PublicNav } from "../components/PublicNav";
import { SkipLink } from "../components/SkipLink";
import { authClient } from "../lib/auth-client";
import { useDocumentTitle } from "../lib/use-document-title";

export function PublicShell({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  useDocumentTitle(`${title} — semai-tuai`);
  const { data: session } = authClient.useSession();
  return (
    <div data-scroll-page className="paper-grain min-h-dvh">
      <SkipLink />
      <header className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-8">
        <Brand />
        <div className="flex items-center gap-3">
          <PublicNav />
          <Link to={session ? "/" : "/login"} search={{}} className="text-[0.84rem] font-medium text-accent-dark hover:underline">
            {session ? "Daftar buku" : "Masuk"}
          </Link>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto min-h-dvh max-w-5xl px-5 pb-16 sm:px-8">
        <h1 className="font-display text-[2.6rem] font-medium tracking-tight text-ink">{title}</h1>
        <p className="mt-2 max-w-2xl text-[0.92rem] leading-relaxed text-ink-soft">{intro}</p>
        {children}
        {session ? null : <AccountContact className="mt-12 text-[0.84rem] text-ink-soft" />}
      </main>
    </div>
  );
}
