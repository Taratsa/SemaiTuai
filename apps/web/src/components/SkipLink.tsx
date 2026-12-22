/** Keyboard-first shortcut past the header to the page's main content. */
export function SkipLink({ target = "main-content" }: { target?: string }) {
  return (
    <a
      href={`#${target}`}
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:inline-flex focus:h-10 focus:items-center focus:rounded-lg focus:bg-ink focus:px-4 focus:text-sm focus:font-medium focus:text-surface focus:shadow-lg"
    >
      Lewati ke konten utama
    </a>
  );
}
