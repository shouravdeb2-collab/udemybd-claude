import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { SearchableSelect } from "../components/SearchableSelect";
import { AccessPeriod, type Period } from "../components/AccessPeriod";
import { PeriodFields } from "../components/PeriodFields";

type Tool = { id: string; name: string };
type UserRow = { id: string; full_name: string; email: string };
type ToolAccount = { id: string; label: string; status: string; tool_id: string; tool_name: string };
type Grant = Period & {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  tool_account_id: string;
  account_label: string;
  tool_name: string;
};

// Today in the admin's own time zone, as YYYY-MM-DD.
const todayLocal = () => new Date().toLocaleDateString("en-CA");
const emptyGrant = () => ({ user_id: "", tool_account_id: "", start_date: todayLocal(), end_date: "" });

export function AdminAccess() {
  const qc = useQueryClient();
  const { data: tools } = useQuery<Tool[]>({ queryKey: ["admin-tools"], queryFn: api.listTools });
  const { data: users } = useQuery<UserRow[]>({ queryKey: ["admin-users"], queryFn: api.listUsers });
  const { data: accounts } = useQuery<ToolAccount[]>({ queryKey: ["admin-tool-accounts"], queryFn: api.listToolAccounts });
  const { data: grants } = useQuery<Grant[]>({ queryKey: ["admin-access"], queryFn: api.listAccess });

  const [accForm, setAccForm] = useState({ tool_id: "", label: "", cookies: "" });
  const [accError, setAccError] = useState("");
  const [grantForm, setGrantForm] = useState(emptyGrant);
  const [editing, setEditing] = useState<{ id: string; start_date: string; end_date: string } | null>(null);
  const [grantError, setGrantError] = useState("");

  const createAccount = useMutation({
    mutationFn: () => {
      let cookies;
      try {
        cookies = JSON.parse(accForm.cookies);
      } catch {
        throw new Error("Cookies must be valid JSON — paste the array you exported from your own browser.");
      }
      if (!Array.isArray(cookies)) throw new Error("Cookies JSON must be an array.");
      return api.createToolAccount({ tool_id: accForm.tool_id, label: accForm.label, cookies });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-tool-accounts"] });
      setAccForm({ tool_id: "", label: "", cookies: "" });
    },
    onError: (e) => setAccError((e as Error).message),
  });

  // An empty cookies box keeps the session that is already saved.
  const [accEdit, setAccEdit] = useState<{ id: string; label: string; cookies: string } | null>(null);
  const [accEditError, setAccEditError] = useState("");

  const updateAccount = useMutation({
    mutationFn: ({ id, label, cookies }: { id: string; label: string; cookies: string }) => {
      if (!cookies.trim()) return api.updateToolAccount(id, { label });
      let parsed;
      try {
        parsed = JSON.parse(cookies);
      } catch {
        throw new Error("Cookies must be valid JSON.");
      }
      if (!Array.isArray(parsed) || parsed.length === 0) throw new Error("Cookies JSON must be a non-empty array.");
      return api.updateToolAccount(id, { label, cookies: parsed });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-tool-accounts"] });
      qc.invalidateQueries({ queryKey: ["admin-access"] });
      setAccEdit(null);
    },
    onError: (e) => setAccEditError((e as Error).message),
  });

  const removeAccount = useMutation({
    mutationFn: (id: string) => api.deleteToolAccount(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-tool-accounts"] }),
  });

  const grantAccess = useMutation({
    mutationFn: () => api.grantAccess(grantForm),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-access"] });
      setGrantForm(emptyGrant());
    },
    onError: (e) => setGrantError((e as Error).message),
  });

  const updateAccess = useMutation({
    mutationFn: ({ id, ...dates }: { id: string; start_date: string; end_date: string }) => api.updateAccess(id, dates),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-access"] });
      setEditing(null);
    },
    onError: (e) => setGrantError((e as Error).message),
  });

  const revokeAccess = useMutation({
    mutationFn: (id: string) => api.revokeAccess(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-access"] }),
  });

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-white/10 bg-white/5 p-5">
        <h2 className="font-medium mb-1">Add a captured account session</h2>
        <p className="text-xs text-white/40 mb-4">
          Log in to the tool yourself in your own browser, export that session's cookies (e.g. with a cookie-export
          extension) and paste the JSON array below. Only the session is stored — never the account's email or
          password.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAccError("");
            createAccount.mutate();
          }}
          className="space-y-3"
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <select
              className="rounded-md bg-black/30 border border-white/15 px-3 py-2"
              value={accForm.tool_id}
              onChange={(e) => setAccForm({ ...accForm, tool_id: e.target.value })}
              required
            >
              <option value="">Select tool…</option>
              {tools?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <input
              placeholder="Label (e.g. ChatGPT seat #1)"
              className="rounded-md bg-black/30 border border-white/15 px-3 py-2"
              value={accForm.label}
              onChange={(e) => setAccForm({ ...accForm, label: e.target.value })}
              required
            />
          </div>
          <textarea
            placeholder='[{"name":"session","value":"...","domain":".chatgpt.com","path":"/"}]'
            className="w-full rounded-md bg-black/30 border border-white/15 px-3 py-2 h-28 font-mono text-xs"
            value={accForm.cookies}
            onChange={(e) => setAccForm({ ...accForm, cookies: e.target.value })}
            required
          />
          <button className="rounded-md bg-indigo-600 hover:bg-indigo-500 py-2 px-4 text-sm font-medium">
            Save account
          </button>
        </form>
        {accError && <p className="text-sm text-red-400 mt-2">{accError}</p>}

        <div className="mt-4 divide-y divide-white/10">
          {accounts?.map((a) => (
            <div key={a.id} className="py-2 text-sm">
              <div className="flex items-center justify-between">
                <span>
                  {a.tool_name} — {a.label}{" "}
                  <span className="text-white/40">({a.status})</span>
                </span>
                <span className="flex gap-4 text-xs">
                  <button
                    onClick={() => {
                      setAccEditError("");
                      setAccEdit({ id: a.id, label: a.label, cookies: "" });
                    }}
                    className="text-indigo-300 hover:text-indigo-200"
                  >
                    Edit
                  </button>
                  <button onClick={() => removeAccount.mutate(a.id)} className="text-red-400 hover:text-red-300">
                    Remove
                  </button>
                </span>
              </div>
              {accEdit?.id === a.id && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setAccEditError("");
                    updateAccount.mutate(accEdit);
                  }}
                  className="mt-2 space-y-3"
                >
                  <label className="block text-xs text-white/60 space-y-1">
                    <span className="block">Label</span>
                    <input
                      className="w-full rounded-md bg-black/30 border border-white/15 px-3 py-2 text-sm text-white"
                      value={accEdit.label}
                      onChange={(e) => setAccEdit({ ...accEdit, label: e.target.value })}
                      required
                    />
                  </label>
                  <label className="block text-xs text-white/60 space-y-1">
                    <span className="block">New cookies (leave empty to keep the saved ones)</span>
                    <textarea
                      className="w-full rounded-md bg-black/30 border border-white/15 px-3 py-2 h-28 font-mono text-xs text-white"
                      value={accEdit.cookies}
                      onChange={(e) => setAccEdit({ ...accEdit, cookies: e.target.value })}
                    />
                  </label>
                  <div className="flex gap-3">
                    <button className="rounded-md bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-medium">Save</button>
                    <button type="button" onClick={() => setAccEdit(null)} className="py-2 text-white/60 hover:text-white">Cancel</button>
                  </div>
                  {accEditError && <p className="text-sm text-red-400">{accEditError}</p>}
                </form>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-white/10 bg-white/5 p-5">
        <h2 className="font-medium mb-4">Grant access to an employee</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setGrantError("");
            grantAccess.mutate();
          }}
          className="grid sm:grid-cols-2 gap-3"
        >
          <SearchableSelect
            placeholder="Search employee by name or email…"
            value={grantForm.user_id}
            onChange={(v) => setGrantForm({ ...grantForm, user_id: v })}
            options={(users || []).map((u) => ({ value: u.id, label: u.full_name, sublabel: u.email }))}
          />
          <SearchableSelect
            placeholder="Search tool account…"
            value={grantForm.tool_account_id}
            onChange={(v) => setGrantForm({ ...grantForm, tool_account_id: v })}
            options={(accounts || []).map((a) => ({ value: a.id, label: `${a.tool_name} — ${a.label}` }))}
          />
          <div className="sm:col-span-2 grid sm:grid-cols-3 gap-3">
            <PeriodFields value={grantForm} onChange={(dates) => setGrantForm((f) => ({ ...f, ...dates }))} />
          </div>
          <button className="sm:col-span-2 rounded-md bg-indigo-600 hover:bg-indigo-500 py-2 text-sm font-medium">
            Grant
          </button>
        </form>
        {grantError && <p className="text-sm text-red-400 mt-2">{grantError}</p>}

        <div className="mt-4 divide-y divide-white/10">
          {grants?.map((g) => (
            <div key={g.id} className="py-2 text-sm">
              <div className="grid sm:grid-cols-[2fr_3fr_auto] items-center gap-x-4 gap-y-1">
                <span>
                  {g.full_name} → {g.tool_name} ({g.account_label})
                </span>
                <AccessPeriod start_date={g.start_date} end_date={g.end_date} period={g.period} />
                <span className="flex gap-3 text-xs">
                  <button
                    onClick={() => {
                      setGrantError("");
                      setEditing({ id: g.id, start_date: g.start_date || todayLocal(), end_date: g.end_date || "" });
                    }}
                    className="text-indigo-300 hover:text-indigo-200"
                  >
                    Edit dates
                  </button>
                  <button onClick={() => revokeAccess.mutate(g.id)} className="text-red-400 hover:text-red-300">
                    Revoke
                  </button>
                </span>
              </div>
              {editing?.id === g.id && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setGrantError("");
                    updateAccess.mutate(editing);
                  }}
                  className="mt-2 flex flex-wrap items-end gap-3"
                >
                  <PeriodFields value={editing} onChange={(dates) => setEditing({ ...editing, ...dates })} />
                  <button className="rounded-md bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-medium">
                    Save dates
                  </button>
                  <button type="button" onClick={() => setEditing(null)} className="py-2 text-white/60 hover:text-white">
                    Cancel
                  </button>
                </form>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
