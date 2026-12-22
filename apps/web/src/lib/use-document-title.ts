import { useEffect } from "react";

/** Gives every route a descriptive browser-tab title and a page name for screen readers. */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
