export type Period = {
  start_date: string | null;
  end_date: string | null;
  period: "active" | "expired" | "upcoming";
};

// "2026-12-26" -> "26 Dec 2026". The dates are plain days, so they are
// formatted in UTC to keep them from shifting with the viewer's zone.
function formatDay(day: string) {
  return new Date(day).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function AccessPeriod({ start_date, end_date, period }: Period) {
  if (!start_date || !end_date) return <span className="text-white/40">No dates set</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className={period === "expired" ? "text-red-300" : "text-white/70"}>
        {formatDay(start_date)} – {formatDay(end_date)}
      </span>
      {period === "expired" && <strong className="text-lg leading-none font-bold text-red-500">EXPIRED</strong>}
      {period === "upcoming" && <span className="text-amber-300">Not started</span>}
    </span>
  );
}
