import "./fonts/semai-sans.css";
import "@fontsource-variable/jetbrains-mono/index.css";
import "./styles.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import { PageLoader } from "./components/PageLoader";
import { routeTree } from "./router";

// A tab opened before a deploy asks for page chunks that are gone; reloading picks up the new ones.
window.addEventListener("vite:preloadError", () => {
  if (navigator.onLine) window.location.reload();
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 5_000,
    },
  },
});

const router = createRouter({ routeTree, defaultPreload: "intent", defaultPendingComponent: PageLoader });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Root element #root is missing");

createRoot(rootElement).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
    <Toaster
      position="bottom-right"
      closeButton
      toastOptions={{
        style: {
          background: "#1d1a16",
          color: "#fffdf8",
          border: "1px solid #3a342d",
          fontFamily: "'Semai Sans', sans-serif",
          fontSize: "0.82rem",
        },
      }}
    />
  </QueryClientProvider>,
);
