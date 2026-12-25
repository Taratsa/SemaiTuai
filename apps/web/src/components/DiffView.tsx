import { useMemo } from "react";
import { diffHunks } from "../lib/diff-hunks";
import { cn } from "../lib/utils";

export function DiffView({ before, after, className }: { before: string; after: string; className?: string }) {
  const hunks = useMemo(() => diffHunks(before, after), [before, after]);
  return (
    <div
      role="region"
      aria-label="Perubahan teks"
      tabIndex={0}
      className={cn("divide-y divide-line overflow-auto rounded-lg border border-line bg-paper px-3 py-1 font-mono text-[0.72rem] leading-relaxed whitespace-pre-wrap", className)}
    >
      {hunks.length === 0 ? <p className="py-2 text-muted">Tidak ada perbedaan kata.</p> : null}
      {hunks.map((hunk, index) => (
        <div key={index} className="py-2 text-muted">
          {hunk.map((part, at) =>
            part.added ? (
              <ins key={at} className="bg-moss/25 font-semibold text-ink no-underline">{part.value}</ins>
            ) : part.removed ? (
              <del key={at} className="bg-red-200/70 text-red-800">{part.value}</del>
            ) : (
              <span key={at}>{part.value}</span>
            ),
          )}
        </div>
      ))}
    </div>
  );
}
