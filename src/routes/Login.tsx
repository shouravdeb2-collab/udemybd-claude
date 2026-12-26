import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth-context";
import { ContactButtons } from "../components/ContactButtons";

export function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { refresh, signedOutReason } = useAuth();
  const navigate = useNavigate();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const me = await api.login(email, password);
      await refresh();
      navigate({ to: me.role === "admin" ? "/admin/tools" : "/dashboard" });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-white/5 border border-white/10 rounded-xl p-8 space-y-4">
        <h1 className="text-xl font-semibold">Tool.Pendolux.Com</h1>
        <p className="text-sm text-white/60">Internal sign-in for team members only.</p>
        <div className="space-y-1">
          <label className="text-sm text-white/70">Email</label>
          <input
            className="w-full rounded-md bg-black/30 border border-white/15 px-3 py-2 outline-none focus:border-white/40"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1">
          <label className="text-sm text-white/70">Password</label>
          <input
            className="w-full rounded-md bg-black/30 border border-white/15 px-3 py-2 outline-none focus:border-white/40"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        {!error && signedOutReason && <p className="text-sm text-amber-300">{signedOutReason}</p>}
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button
          disabled={busy}
          className="w-full rounded-md bg-indigo-600 hover:bg-indigo-500 transition py-2 font-medium disabled:opacity-50"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <ContactButtons onLogin />
      </form>
    </div>
  );
}
