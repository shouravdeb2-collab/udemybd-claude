import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useAuth } from "../lib/auth-context";

const tabs = [
  { to: "/admin/users", label: "Employees" },
  { to: "/admin/tools", label: "Tools" },
  { to: "/admin/access", label: "Access" },
  { to: "/admin/logs", label: "Logs" },
  { to: "/admin/settings", label: "Settings" },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <div className="min-h-screen max-w-5xl mx-auto px-6 py-8">
      <header className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-lg font-semibold">Tool.Pendolux.Com — Admin</h1>
          <p className="text-sm text-white/60">Signed in as {user?.full_name}</p>
        </div>
        <button onClick={() => logout()} className="text-sm text-white/60 hover:text-white">
          Sign out
        </button>
      </header>
      <nav className="flex gap-2 mb-6 border-b border-white/10">
        {tabs.map((t) => (
          <Link
            key={t.to}
            to={t.to}
            className={`px-3 py-2 text-sm rounded-t-md ${
              pathname === t.to ? "bg-white/10 text-white" : "text-white/50 hover:text-white"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
