import { useState } from "react";

const DAY_MS = 86_400_000;
const MAX_DAYS = 3650;

type Range = { start_date: string; end_date: string };

// Both days are included, so 1 day means start and end are the same date.
const endAfter = (start: string, days: number) =>
  new Date(Date.parse(start) + (days - 1) * DAY_MS).toISOString().slice(0, 10);

function countDays({ start_date, end_date }: Range) {
  const days = (Date.parse(end_date) - Date.parse(start_date)) / DAY_MS + 1;
  return days >= 1 ? days : "";
}

const inputClass =
  "w-full rounded-md bg-black/30 border border-white/15 px-3 py-2 text-sm text-white [color-scheme:dark]";

export function PeriodFields({ value, onChange }: { value: Range; onChange: (next: Range) => void }) {
  // Set when the admin typed a number of days, so that moving the start
  // date afterwards moves the end date with it.
  const [length, setLength] = useState<number | null>(null);
  const [typed, setTyped] = useState("");

  const changeStart = (start_date: string) => {
    const end_date = length && start_date && value.end_date ? endAfter(start_date, length) : value.end_date;
    onChange({ start_date, end_date });
  };

  const changeDays = (text: string) => {
    const days = Math.min(Math.floor(Number(text)), MAX_DAYS);
    const valid = days >= 1 && value.start_date !== "";
    setTyped(valid ? String(days) : text);
    setLength(valid ? days : null);
    onChange({ ...value, end_date: valid ? endAfter(value.start_date, days) : "" });
  };

  return (
    <>
      <label className="text-xs text-white/60 space-y-1">
        <span className="block">Start date</span>
        <input type="date" className={inputClass} value={value.start_date} onChange={(e) => changeStart(e.target.value)} required />
      </label>
      <label className="text-xs text-white/60 space-y-1">
        <span className="block">Days</span>
        <input
          type="number"
          min={1}
          max={MAX_DAYS}
          placeholder="e.g. 30"
          className={inputClass}
          // Falls back to what was typed while there is no end date yet.
          value={value.end_date ? countDays(value) : length ? "" : typed}
          onChange={(e) => changeDays(e.target.value)}
        />
      </label>
      <label className="text-xs text-white/60 space-y-1">
        <span className="block">End date</span>
        <input
          type="date"
          className={inputClass}
          value={value.end_date}
          onChange={(e) => {
            setLength(null);
            setTyped("");
            onChange({ ...value, end_date: e.target.value });
          }}
          required
        />
      </label>
    </>
  );
}
