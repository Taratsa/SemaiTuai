import { LoaderCircle } from "lucide-react";

export function PageLoader() {
  return (
    <div role="status" className="paper-grain flex h-dvh items-center justify-center">
      <LoaderCircle className="h-5 w-5 animate-spin text-accent" aria-hidden="true" />
      <span className="sr-only">Memuat…</span>
    </div>
  );
}
