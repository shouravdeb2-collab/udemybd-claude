import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "./api";
import { recheckToolSessions } from "./extension-bridge";
import { bootData, clearBootData } from "./boot";

const SESSION_CHECK_MS = 5000;

type Me = { id: string; email: string; full_name: string; role: "admin" | "employee" };

type AuthState = {
  user: Me | null;
  loading: boolean;
  signedOutReason: string;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthCtx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(bootData()?.user ?? null);
  const [loading, setLoading] = useState(!bootData());
  const [signedOutReason, setSignedOutReason] = useState("");

  const refresh = async () => {
    try {
      const me = await api.me();
      setUser(me);
      setSignedOutReason("");
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  // Employees have one login at a time: leave this page once the server
  // says it was replaced. Network and server errors are ignored.
  const isEmployee = user?.role === "employee";
  useEffect(() => {
    if (!isEmployee) return;
    const timer = setInterval(async () => {
      try {
        await api.checkSession();
      } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 401) return;
        recheckToolSessions();
        clearBootData();
        setSignedOutReason(err.message);
        setUser(null);
      }
    }, SESSION_CHECK_MS);
    return () => clearInterval(timer);
  }, [isEmployee]);

  const logout = async () => {
    await api.logout();
    clearBootData();
    setUser(null);
  };

  return <AuthCtx.Provider value={{ user, loading, signedOutReason, refresh, logout }}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
