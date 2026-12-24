import { useEffect, useRef } from "react";

/** Public by design; the matching secret stays on the server. */
const SITE_KEY = "0x4AAAAAAG_CVt09qm91t2Xc";

declare global {
  interface Window {
    turnstile?: {
      render(container: HTMLElement, options: Record<string, unknown>): string;
      remove(widgetId: string): void;
    };
  }
}

let script: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (script) return script;
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const element = document.createElement("script");
  element.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  element.async = true;
  element.onload = () => resolve();
  element.onerror = () => {
    element.remove();
    script = null;
    reject(new Error("Turnstile tidak dapat dimuat"));
  };
  document.head.append(element);
  script = promise;
  return promise;
}

/**
 * `onToken` gets a token, null while one is pending, or "" when the widget cannot run (the server then decides).
 * A token works once: change `key` after each submission to get a new one.
 */
export function Turnstile({ action, onToken }: { action: "login" | "guest_submit"; onToken: (token: string | null) => void }) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let widgetId: string | undefined;
    let cancelled = false;
    onToken(null);
    loadScript().then(
      () => {
        if (cancelled || !container.current || !window.turnstile) return;
        widgetId = window.turnstile.render(container.current, {
          sitekey: SITE_KEY,
          action,
          size: "flexible",
          theme: "light",
          language: "id",
          callback: (token: string) => onToken(token),
          "expired-callback": () => onToken(null),
          "error-callback": () => onToken(""),
        });
      },
      () => {
        if (!cancelled) onToken("");
      },
    );
    return () => {
      cancelled = true;
      if (widgetId !== undefined) window.turnstile?.remove(widgetId);
    };
  }, [action, onToken]);

  return <div ref={container} className="w-full" />;
}
