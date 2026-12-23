import { lazy, Suspense } from "react";
import { PageLoader } from "../components/PageLoader";
import { authClient } from "../lib/auth-client";
import { LandingPage } from "./LandingPage";

const DashboardPage = lazy(() => import("./DashboardPage").then((module) => ({ default: module.DashboardPage })));

/** "/" is the public landing page for visitors and the dashboard for signed-in people. */
export function HomePage() {
  const { data: session, isPending } = authClient.useSession();
  if (isPending) return <PageLoader />;
  if (!session) return <LandingPage />;
  return (
    <Suspense fallback={<PageLoader />}>
      <DashboardPage />
    </Suspense>
  );
}
