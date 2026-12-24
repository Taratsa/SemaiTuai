import { createRootRoute, createRoute, lazyRouteComponent, Outlet } from "@tanstack/react-router";
import { AuthPage } from "./pages/AuthPage";
import { HomePage } from "./pages/HomePage";
import { NotFoundPage } from "./pages/NotFoundPage";

// Each page is its own chunk; only the landing and login screens are in the first download.
const BuildReportPage = lazyRouteComponent(() => import("./pages/BuildReportPage"), "BuildReportPage");
const BookWorkspacePage = lazyRouteComponent(() => import("./pages/BookWorkspacePage"), "BookWorkspacePage");
const ChangelogPage = lazyRouteComponent(() => import("./pages/ChangelogPage"), "ChangelogPage");
const CollectionPage = lazyRouteComponent(() => import("./pages/CollectionPage"), "CollectionPage");
const HasilKerjaPage = lazyRouteComponent(() => import("./pages/HasilKerjaPage"), "HasilKerjaPage");
const LeaderboardPage = lazyRouteComponent(() => import("./pages/LeaderboardPage"), "LeaderboardPage");
const MasukanPage = lazyRouteComponent(() => import("./pages/MasukanPage"), "MasukanPage");
const GuestPage = lazyRouteComponent(() => import("./pages/GuestPage"), "GuestPage");
const PanduanPage = lazyRouteComponent(() => import("./pages/PanduanPage"), "PanduanPage");
const ReviewsPage = lazyRouteComponent(() => import("./pages/ReviewsPage"), "ReviewsPage");
const SettingsPage = lazyRouteComponent(() => import("./pages/SettingsPage"), "SettingsPage");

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

const hasilKerjaRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/hasil-kerja",
  component: HasilKerjaPage,
});

const masukanRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/masukan",
  component: MasukanPage,
});

const panduanRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/panduan",
  component: PanduanPage,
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
  hasilKerjaRoute,
  masukanRoute,
  panduanRoute,
  leaderboardRoute,
  changelogRoute,
  settingsRoute,
  reviewsRoute,
]);
