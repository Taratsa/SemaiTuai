import { Link } from "@tanstack/react-router";
import { History, Library, Trophy } from "lucide-react";
import { cn } from "../lib/utils";

/** Collection, change log, and leaderboard, shown on every screen. `compact` keeps icons only. */
export function PublicNav({ compact = false, className }: { compact?: boolean; className?: string }) {
  const link = "inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[0.8rem] font-medium text-ink-soft hover:bg-paper hover:text-ink";
  const label = compact ? "sr-only" : "hidden sm:inline";
  return (
    <nav aria-label="Halaman bersama" className={cn("flex items-center gap-1", className)}>
      <Link to="/koleksi" title="Koleksi" className={link}>
        <Library className="h-4 w-4" /> <span className={label}>Koleksi</span>
      </Link>
      <Link to="/riwayat" search={{}} title="Riwayat perubahan" className={link}>
        <History className="h-4 w-4" /> <span className={label}>Riwayat</span>
      </Link>
      <Link to="/peringkat" title="Peringkat kontributor" className={link}>
        <Trophy className="h-4 w-4" /> <span className={label}>Peringkat</span>
      </Link>
    </nav>
  );
}
