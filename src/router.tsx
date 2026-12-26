import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  Navigate,
} from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "./lib/auth-context";
import { Login } from "./routes/Login";
import { Dashboard } from "./routes/Dashboard";
import { AdminLayout } from "./routes/AdminLayout";
import { AdminUsers } from "./routes/AdminUsers";
import { AdminTools } from "./routes/AdminTools";
import { AdminAccess } from "./routes/AdminAccess";
import { AdminLogs } from "./routes/AdminLogs";
import { AdminSettings } from "./routes/AdminSettings";

const queryClient = new QueryClient();

function RootComponent() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    </QueryClientProvider>
  );
}

const rootRoute = createRootRoute({ component: RootComponent });

function Gate({ role, children }: { role?: "admin"; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center text-white/50">Loading…</div>;
  if (!user) return <Navigate to="/login" />;
  if (role === "admin" && user.role !== "admin") return <Navigate to="/dashboard" />;
  return <>{children}</>;
}

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: function Index() {
    const { user, loading } = useAuth();
    if (loading) return null;
    if (!user) return <Navigate to="/login" />;
    return <Navigate to={user.role === "admin" ? "/admin/tools" : "/dashboard"} />;
  },
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: Login,
});

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard",
  component: () => (
    <Gate>
      <Dashboard />
    </Gate>
  ),
});

const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin",
  component: () => (
    <Gate role="admin">
      <AdminLayout />
    </Gate>
  ),
});

const adminUsersRoute = createRoute({ getParentRoute: () => adminRoute, path: "/users", component: AdminUsers });
const adminToolsRoute = createRoute({ getParentRoute: () => adminRoute, path: "/tools", component: AdminTools });
const adminAccessRoute = createRoute({ getParentRoute: () => adminRoute, path: "/access", component: AdminAccess });
const adminLogsRoute = createRoute({ getParentRoute: () => adminRoute, path: "/logs", component: AdminLogs });
const adminSettingsRoute = createRoute({ getParentRoute: () => adminRoute, path: "/settings", component: AdminSettings });

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  dashboardRoute,
  adminRoute.addChildren([adminUsersRoute, adminToolsRoute, adminAccessRoute, adminLogsRoute, adminSettingsRoute]),
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
