import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { onLaunchResult, pingExtension, requestLaunch, syncDomains } from "../lib/extension-bridge";
import { useAuth } from "../lib/auth-context";
import { bootData } from "../lib/boot";
import { ContactButtons } from "../components/ContactButtons";
import { AccessPeriod, type Period } from "../components/AccessPeriod";

type ToolRow = Period & {
  tool_id: string;
  name: string;
  icon_url: string | null;
  tool_account_id: string;
  label: string;
  status: string;
  domain: string;
};

export function Dashboard() {
  const { user, logout } = useAuth();
  const [extOk, setExtOk] = useState<boolean | null>(null);
  const [launching, setLaunching] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const { data: tools, isLoading } = useQuery<ToolRow[]>({
    queryKey: ["my-tools"],
    queryFn: api.myTools,
    initialData: () => {
      const boot = bootData();
      return boot && boot.user.id === user?.id ? (boot.tools as ToolRow[]) : undefined;
    },
    initialDataUpdatedAt: 0,
  });

  useEffect(() => {
    pingExtension().then(setExtOk);
  }, []);

  useEffect(
    () =>
      onLaunchResult((r) => {
        if (!r.ok) setNotice(r.error || "The extension could not open this tool.");
      }),
    []
  );

  useEffect(() => {
    if (tools) syncDomains(tools.map((t) => t.domain).filter(Boolean));
  }, [tools]);

  const connect = async (toolAccountId: string) => {
    setNotice("");
    setLaunching(toolAccountId);
    try {
      const res = await api.launch(toolAccountId);
      if (!extOk) {
        setNotice(
          "The Tool.Pendolux.Com browser extension isn't detected. Install it, then click Connect again."
        );
        return;
      }
      requestLaunch(res);
    } catch (err) {
      setNotice((err as Error).message);
    } finally {
      setLaunching(null);
    }
  };

  return (
    <div className="min-h-screen px-6 py-8 max-w-4xl mx-auto">
      <header className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-lg font-semibold">Tool.Pendolux.Com</h1>
          <p className="text-sm text-white/60">Signed in as {user?.full_name}</p>
        </div>
        <button onClick={() => logout()} className="text-sm text-white/60 hover:text-white">
          Sign out
        </button>
      </header>

      {extOk === false && (
        <div className="mb-6 rounded-lg border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200 space-y-2">
          <p>Browser extension not detected — "Connect" won't work without it.</p>
          <p>
            Tip: create a separate Chrome profile for work and install it there. Connect is blocked while
            another extension that can read cookies is enabled in the same profile.
          </p>
          <ol className="list-decimal list-inside space-y-1 text-amber-100/90">
            <li>
              <a href="/downloads/tool-vault-extension.zip" download className="underline font-medium">
                Download the extension (.zip)
              </a>{" "}
              and unzip it anywhere on your PC.
            </li>
            <li>
              Open <code className="bg-black/30 px-1 rounded">chrome://extensions</code> in Chrome.
            </li>
            <li>Turn on "Developer mode" (top-right toggle).</li>
            <li>Click "Load unpacked" and select the unzipped folder.</li>
            <li>Come back here and refresh this page.</li>
          </ol>
        </div>
      )}

      {notice && (
        <div className="mb-6 rounded-lg border border-white/15 bg-white/5 px-4 py-3 text-sm">{notice}</div>
      )}

      {isLoading && <p className="text-white/60">Loading your tools…</p>}

      <div className="grid sm:grid-cols-2 gap-4">
        {tools?.map((t) => (
          <div key={t.tool_account_id} className="rounded-xl border border-white/10 bg-white/5 p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-medium">{t.name}</h2>
              <span className="text-xs text-white/40">{t.label}</span>
            </div>
            {t.end_date && (
              <p className="mb-3 text-sm">
                <AccessPeriod start_date={t.start_date} end_date={t.end_date} period={t.period} />
              </p>
            )}
            <button
              disabled={t.status !== "active" || t.period !== "active" || launching === t.tool_account_id}
              onClick={() => connect(t.tool_account_id)}
              className="w-full rounded-md bg-indigo-600 hover:bg-indigo-500 py-2 text-sm font-medium disabled:opacity-40"
            >
              {t.period === "expired" ? "Expired" : t.period === "upcoming" ? "Not started" : t.status !== "active" ? "Paused" : launching === t.tool_account_id ? "Connecting…" : "Connect"}
            </button>
          </div>
        ))}
        {tools?.length === 0 && !isLoading && (
          <p className="text-white/50 text-sm col-span-2">
            No tools assigned to you yet — ask your admin to grant access.
          </p>
        )}
      </div>

      <div className="mt-6">
        <ContactButtons />
      </div>
    </div>
  );
}
