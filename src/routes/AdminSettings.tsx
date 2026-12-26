import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import type { Contacts } from "../components/ContactButtons";

const inputClass = "w-full rounded-md bg-black/30 border border-white/15 px-3 py-2 text-sm text-white";

const FIELDS = [
  { key: "facebook_url", label: "Facebook link", placeholder: "https://facebook.com/yourpage" },
  { key: "facebook_label", label: "Facebook button text", placeholder: "Facebook" },
  { key: "whatsapp_number", label: "WhatsApp number (with country code)", placeholder: "+8801XXXXXXXXX" },
  { key: "whatsapp_label", label: "WhatsApp button text", placeholder: "WhatsApp" },
] as const;

export function AdminSettings() {
  const qc = useQueryClient();
  const { data } = useQuery<Contacts>({ queryKey: ["contacts"], queryFn: api.contacts });
  const [form, setForm] = useState<Contacts | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (data) setForm((current) => current ?? data);
  }, [data]);

  const save = useMutation({
    mutationFn: () => api.saveContacts(form),
    onSuccess: (saved: Contacts) => {
      qc.setQueryData(["contacts"], saved);
      setForm(saved);
      setMessage({ ok: true, text: "Saved." });
    },
    onError: (e) => setMessage({ ok: false, text: (e as Error).message }),
  });

  if (!form) return <p className="text-white/60">Loading…</p>;

  return (
    <section className="rounded-xl border border-white/10 bg-white/5 p-5">
      <h2 className="font-medium mb-1">Contact buttons</h2>
      <p className="text-xs text-white/40 mb-4">Leave a link or number empty to hide that button.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setMessage(null);
          save.mutate();
        }}
        className="space-y-3"
      >
        <div className="grid sm:grid-cols-2 gap-3">
          {FIELDS.map((f) => (
            <label key={f.key} className="text-xs text-white/60 space-y-1">
              <span className="block">{f.label}</span>
              <input
                className={inputClass}
                placeholder={f.placeholder}
                value={form[f.key]}
                onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-white/70">
          <input
            type="checkbox"
            checked={form.show_on_login}
            onChange={(e) => setForm({ ...form, show_on_login: e.target.checked })}
          />
          Also show the buttons on the login page
        </label>
        <button className="rounded-md bg-indigo-600 hover:bg-indigo-500 py-2 px-4 text-sm font-medium">Save</button>
        {message && <p className={`text-sm ${message.ok ? "text-emerald-400" : "text-red-400"}`}>{message.text}</p>}
      </form>
    </section>
  );
}
