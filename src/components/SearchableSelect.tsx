import { useEffect, useRef, useState } from "react";

export type SearchableOption = {
  value: string;
  label: string;
  sublabel?: string; // e.g. email — also searchable
};

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder,
}: {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) || null;

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const q = query.trim().toLowerCase();
  const filtered = q
    ? options.filter((o) => o.label.toLowerCase().includes(q) || o.sublabel?.toLowerCase().includes(q))
    : options;

  return (
    <div className="relative" ref={rootRef}>
      <input
        className="w-full rounded-md bg-black/30 border border-white/15 px-3 py-2"
        placeholder={placeholder}
        value={open ? query : selected ? `${selected.label}${selected.sublabel ? ` — ${selected.sublabel}` : ""}` : ""}
        onFocus={() => {
          setOpen(true);
          setQuery("");
        }}
        onChange={(e) => setQuery(e.target.value)}
      />
      {open && (
        <div className="absolute z-10 mt-1 w-full max-h-56 overflow-auto rounded-md border border-white/15 bg-[#11161c] shadow-lg">
          {filtered.length === 0 && <div className="px-3 py-2 text-sm text-white/40">No matches</div>}
          {filtered.map((o) => (
            <button
              type="button"
              key={o.value}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
                setQuery("");
              }}
              className={`w-full text-left px-3 py-2 text-sm hover:bg-white/10 ${
                o.value === value ? "bg-white/5" : ""
              }`}
            >
              <div>{o.label}</div>
              {o.sublabel && <div className="text-xs text-white/40">{o.sublabel}</div>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
