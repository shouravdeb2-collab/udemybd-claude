import { Fragment, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";

type Tool = { id: string; name: string; slug: string; domain: string; launch_url: string | null; is_active: boolean };

export function AdminTools() {
  const qc = useQueryClient();
  const { data: tools } = useQuery<Tool[]>({ queryKey: ["admin-tools"], queryFn: api.listTools });
  const [form, setForm] = useState({ name: "", slug: "", domain: "", launch_url: "" });
  const [error, setError] = useState("");

  const createTool = useMutation({
    mutationFn: () => api.createTool(form),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-tools"] });
      setForm({ name: "", slug: "", domain: "", launch_url: "" });
    },
    onError: (e) => setError((e as Error).message),
  });

  const [editing, setEditing] = useState<{ id: string; name: string; domain: string; launch_url: string } | null>(null);
  const [editError, setEditError] = useState("");

  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string; name: string; domain: string; launch_url: string }) =>
      api.updateTool(id, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-tools"] });
      qc.invalidateQueries({ queryKey: ["admin-tool-accounts"] });
      qc.invalidateQueries({ queryKey: ["admin-access"] });
      setEditing(null);
    },
    onError: (e) => setEditError((e as Error).message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteTool(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-tools"] }),
  });

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-white/10 bg-white/5 p-5">
        <h2 className="font-medium mb-4">Add a tool</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setError("");
            createTool.mutate();
          }}
          className="grid sm:grid-cols-4 gap-3"
        >
          <input
            placeholder="Name (e.g. ChatGPT Plus)"
            className="rounded-md bg-black/30 border border-white/15 px-3 py-2"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
          <input
            placeholder="Slug (e.g. chatgpt)"
            className="rounded-md bg-black/30 border border-white/15 px-3 py-2"
            value={form.slug}
            onChange={(e) => setForm({ ...form, slug: e.target.value })}
            required
          />
          <input
            placeholder="Cookie domain (e.g. chatgpt.com)"
            className="rounded-md bg-black/30 border border-white/15 px-3 py-2"
            value={form.domain}
            onChange={(e) => setForm({ ...form, domain: e.target.value })}
            required
          />
          <input
            placeholder="Launch URL (optional)"
            className="rounded-md bg-black/30 border border-white/15 px-3 py-2"
            value={form.launch_url}
            onChange={(e) => setForm({ ...form, launch_url: e.target.value })}
          />
          <button className="sm:col-span-4 rounded-md bg-indigo-600 hover:bg-indigo-500 py-2 text-sm font-medium">
            Add tool
          </button>
        </form>
        {error && <p className="text-sm text-red-400 mt-2">{error}</p>}
        <p className="text-xs text-white/40 mt-3">
          Add the captured session (cookies) for each account under the "Access" tab, after you log in to the tool
          yourself and export your own browser's cookies for that domain.
        </p>
      </section>

      <section className="rounded-xl border border-white/10 bg-white/5">
        <table className="w-full text-sm">
          <thead className="text-white/50 text-left">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Domain</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {tools?.map((t) => (
              <Fragment key={t.id}>
                <tr className="border-t border-white/10">
                  <td className="px-4 py-3">{t.name}</td>
                  <td className="px-4 py-3 text-white/70">{t.domain}</td>
                  <td className="px-4 py-3 text-right space-x-4">
                    <button
                      onClick={() => {
                        setEditError("");
                        setEditing({ id: t.id, name: t.name, domain: t.domain, launch_url: t.launch_url || "" });
                      }}
                      className="text-indigo-300 hover:text-indigo-200"
                    >
                      Edit
                    </button>
                    <button onClick={() => remove.mutate(t.id)} className="text-red-400 hover:text-red-300">
                      Remove
                    </button>
                  </td>
                </tr>
                {editing?.id === t.id && (
                  <tr>
                    <td colSpan={3} className="px-4 pb-4">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          setEditError("");
                          update.mutate(editing);
                        }}
                        className="grid sm:grid-cols-3 gap-3"
                      >
                        <label className="text-xs text-white/60 space-y-1">
                          <span className="block">Name</span>
                          <input
                            className="w-full rounded-md bg-black/30 border border-white/15 px-3 py-2 text-sm text-white"
                            value={editing.name}
                            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                            required
                          />
                        </label>
                        <label className="text-xs text-white/60 space-y-1">
                          <span className="block">Cookie domain</span>
                          <input
                            className="w-full rounded-md bg-black/30 border border-white/15 px-3 py-2 text-sm text-white"
                            value={editing.domain}
                            onChange={(e) => setEditing({ ...editing, domain: e.target.value })}
                            required
                          />
                        </label>
                        <label className="text-xs text-white/60 space-y-1">
                          <span className="block">Launch URL (optional)</span>
                          <input
                            className="w-full rounded-md bg-black/30 border border-white/15 px-3 py-2 text-sm text-white"
                            value={editing.launch_url}
                            onChange={(e) => setEditing({ ...editing, launch_url: e.target.value })}
                          />
                        </label>
                        <div className="sm:col-span-3 flex gap-3">
                          <button className="rounded-md bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-medium">Save</button>
                          <button type="button" onClick={() => setEditing(null)} className="py-2 text-white/60 hover:text-white">Cancel</button>
                        </div>
                      </form>
                      {editError && <p className="text-sm text-red-400 mt-2">{editError}</p>}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
