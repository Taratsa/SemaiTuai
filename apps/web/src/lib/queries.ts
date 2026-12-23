import { useQuery } from "@tanstack/react-query";
import type { BookDetail, BookSummary, BuildSummary, ReviewQueue } from "@semai-tuai/shared";
import { apiFetch } from "./api";

export function useBooks(enabled: boolean) {
  return useQuery({
    queryKey: ["books"],
    queryFn: () => apiFetch<{ books: BookSummary[] }>("/api/books").then((response) => response.books),
    enabled,
  });
}

export function useBook(bookId: string) {
  return useQuery({
    queryKey: ["book", bookId],
    queryFn: () =>
      apiFetch<{ book: BookDetail }>(`/api/books/${bookId}`).then((response) => response.book),
    enabled: Boolean(bookId),
    refetchInterval: (query) => {
      const book = query.state.data;
      const sourceBusy =
        book?.sourceFile?.status === "processing" || book?.sourceFile?.status === "uploaded";
      const buildBusy = book?.latestBuild?.status === "queued" || book?.latestBuild?.status === "running";
      const ocrBusy = book?.sourceFile?.ocrStatus === "queued" || book?.sourceFile?.ocrStatus === "running";
      return sourceBusy || buildBusy || ocrBusy ? 1500 : false;
    },
  });
}

export function useBuilds(bookId: string, enabled = true) {
  return useQuery({
    queryKey: ["builds", bookId],
    queryFn: () =>
      apiFetch<{ builds: BuildSummary[] }>(`/api/books/${bookId}/builds`).then((response) => response.builds),
    enabled: Boolean(bookId) && enabled,
    refetchInterval: (query) => {
      const builds = query.state.data;
      return builds?.some((build) => build.status === "queued" || build.status === "running") ? 1200 : false;
    },
  });
}

export function useReviews(enabled: boolean) {
  return useQuery({
    queryKey: ["reviews"],
    queryFn: () => apiFetch<ReviewQueue>("/api/reviews"),
    enabled,
    refetchInterval: 15_000,
  });
}
