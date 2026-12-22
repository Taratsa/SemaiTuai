import { createRootRoute, createRoute, Outlet } from "@tanstack/react-router";
import { AuthPage } from "./pages/AuthPage";
import { BuildReportPage } from "./pages/BuildReportPage";
import { BookWorkspacePage } from "./pages/BookWorkspacePage";
import { ChangelogPage } from "./pages/ChangelogPage";
import { CollectionPage } from "./pages/CollectionPage";
import { HomePage } from "./pages/HomePage";
import { LeaderboardPage } from "./pages/LeaderboardPage";
import { GuestPage } from "./pages/GuestPage";
import { ReviewsPage } from "./pages/ReviewsPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { SettingsPage } from "./pages/SettingsPage";

const rootRoute = createRootRoute({
  component: () => <Outlet />,
  notFoundComponent: NotFoundPage,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: (search: Record<string, unknown>): { next?: string } => ({
    next: typeof search.next === "string" ? search.next : undefined,
  }),
  component: AuthPage,
});

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: HomePage,
});

const bookRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/books/$bookId",
  component: BookWorkspacePage,
});

const guestRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/guest/$token",
  component: GuestPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: SettingsPage,
});

const collectionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/koleksi",
  component: CollectionPage,
});

const reportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/books/$bookId/builds/$buildId",
  component: BuildReportPage,
});

const changelogRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/riwayat",
  validateSearch: (search: Record<string, unknown>): { buku?: string } => ({
    buku: typeof search.buku === "string" ? search.buku : undefined,
  }),
  component: ChangelogPage,
});

const leaderboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/peringkat",
  component: LeaderboardPage,
});

const reviewsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tinjauan",
  component: ReviewsPage,
});

export const routeTree = rootRoute.addChildren([
  loginRoute,
  dashboardRoute,
  bookRoute,
  guestRoute,
  reportRoute,
  collectionRoute,
  leaderboardRoute,
  changelogRoute,
  settingsRoute,
  reviewsRoute,
]);
