import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";

type LogRow = {
  id: string;
  full_name: string;
  tool_name: string;
  account_label: string;
  action: string;
  ip_address: string | null;
  created_at: string;
};

export function AdminLogs() {
  const { data: logs } = useQuery<LogRow[]>({ queryKey: ["admin-logs"], queryFn: api.listLogs });

  return (
    <section className="rounded-xl border border-white/10 bg-white/5">
      <table className="w-full text-sm">
        <thead className="text-white/50 text-left">
          <tr>
            <th className="px-4 py-3">When</th>
            <th className="px-4 py-3">Employee</th>
            <th className="px-4 py-3">Tool</th>
            <th className="px-4 py-3">IP</th>
          </tr>
        </thead>
        <tbody>
          {logs?.map((l) => (
            <tr key={l.id} className="border-t border-white/10">
              <td className="px-4 py-3 text-white/70">{new Date(l.created_at).toLocaleString()}</td>
              <td className="px-4 py-3">{l.full_name}</td>
              <td className="px-4 py-3">
                {l.tool_name} ({l.account_label})
              </td>
              <td className="px-4 py-3 text-white/50">{l.ip_address}</td>
            </tr>
          ))}
          {logs?.length === 0 && (
            <tr>
              <td className="px-4 py-3 text-white/40" colSpan={4}>
                No activity yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
