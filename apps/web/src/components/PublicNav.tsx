import { Link } from "@tanstack/react-router";
import { BookOpenCheck, CircleHelp, History, Inbox, Library, MessageSquare, Users } from "lucide-react";
import { authClient } from "../lib/auth-client";
import { useReviews } from "../lib/queries";
import { cn } from "../lib/utils";

/** Collection, change log, and contributor list, shown on every screen; reviewers also get their queue. `compact` keeps icons only. */
export function PublicNav({ compact = false, className }: { compact?: boolean; className?: string }) {
  const link = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 py-1 text-[0.8rem] font-medium text-ink-soft hover:bg-paper hover:text-ink";
  const label = compact ? "sr-only" : "hidden sm:inline";
  const { data: session } = authClient.useSession();
  const reviews = useReviews(Boolean(session)).data;
  const waiting = (reviews?.submissions.length ?? 0) + (reviews?.books.length ?? 0);
  return (
    <nav aria-label="Halaman bersama" className={cn("flex flex-wrap items-center gap-1", className)}>
      <Link to="/koleksi" title="Koleksi" className={link}>
        <Library className="h-4 w-4" /> <span className={label}>Koleksi</span>
      </Link>
      <Link to="/hasil-kerja" title="Hasil Kerja" className={link}>
        <BookOpenCheck className="h-4 w-4" /> <span className={label}>Hasil Kerja</span>
      </Link>
      <Link to="/riwayat" search={{}} title="Riwayat perubahan" className={link}>
        <History className="h-4 w-4" /> <span className={label}>Riwayat</span>
      </Link>
      <Link to="/peringkat" title="Daftar Kontributor" className={link}>
        <Users className="h-4 w-4" /> <span className={label}>Daftar Kontributor</span>
      </Link>
      <Link to="/panduan" title="Panduan" className={link}>
        <CircleHelp className="h-4 w-4" /> <span className={label}>Panduan</span>
      </Link>
      <Link to="/masukan" title="Masukan" className={link}>
        <MessageSquare className="h-4 w-4" /> <span className={label}>Masukan</span>
      </Link>
      {reviews?.canReview ? (
        <Link to="/tinjauan" title={`Tinjauan: ${waiting} menunggu`} className={link}>
          <Inbox className="h-4 w-4" /> <span className={label}>Tinjauan</span>
          {waiting > 0 ? <span className="rounded-full bg-accent px-1.5 text-[0.68rem] font-semibold text-white">{waiting}</span> : null}
        </Link>
      ) : null}
    </nav>
  );
}
