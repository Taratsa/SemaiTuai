import { Link } from "@tanstack/react-router";
import { cn } from "../lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={cn("h-9 w-9 shrink-0", className)}>
      <rect width="40" height="40" rx="10" fill="var(--color-ink)" />
      <path d="M11 9.5h13.2a4.3 4.3 0 0 1 4.3 4.3v16.7H15.3A4.3 4.3 0 0 1 11 26.2V9.5Z" fill="var(--color-surface)" />
      <path d="M15.3 9.5v21" stroke="var(--color-accent)" strokeWidth="2.6" />
      <path d="M19.8 15.7h5.4M19.8 20h5.4M19.8 24.3h3.6" stroke="var(--color-ink)" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({
  compact = false,
  to = "/",
  className,
}: {
  compact?: boolean;
  to?: string;
  className?: string;
}) {
  return (
    <Link to={to} className={cn("group inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap", className)}>
      <BrandMark className="transition-transform duration-200 group-hover:-rotate-3" />
      <span className="flex flex-col">
        <span className="font-display text-[1.42rem] leading-none font-semibold tracking-[-0.02em] text-ink">
          semai-tuai
        </span>
        {!compact ? <span className="rule-label mt-1.5">PDF pindaian → EPUB</span> : null}
      </span>
      <span className="sr-only"> — beranda</span>
    </Link>
  );
}
