import { LoaderCircle } from "lucide-react";
import { authClient } from "../lib/auth-client";
import { DashboardPage } from "./DashboardPage";
import { LandingPage } from "./LandingPage";

/** "/" is the public landing page for visitors and the dashboard for signed-in people. */
export function HomePage() {
  const { data: session, isPending } = authClient.useSession();
  if (isPending) {
    return (
      <div className="paper-grain flex h-dvh items-center justify-center">
        <LoaderCircle className="h-5 w-5 animate-spin text-accent" />
      </div>
    );
  }
  return session ? <DashboardPage /> : <LandingPage />;
}
