"use client";

import { useState } from "react";
import { DEFAULT_RANGE, isDefaultRange, MAX_DAYS, rangeDays, type DateRange } from "@/lib/range";

const input =
  "h-9 border border-mist/35 bg-void/85 px-2 font-display text-[11px] tracking-[0.08em] text-mist [color-scheme:dark] focus-visible:border-mist focus-visible:outline-none";

/** Hairline start/end date inputs for the tide window. Commits only valid windows. */
export function RangePicker({
  range,
  disabled,
  onChange,
}: {
  range: DateRange;
  disabled?: boolean;
  onChange: (range: DateRange) => void;
}) {
  const [draft, setDraft] = useState(range);
  const [synced, setSynced] = useState(range);
  if (synced !== range) {
    setSynced(range);
    setDraft(range);
  }

  const valid = (r: DateRange) => r.start <= r.end && rangeDays(r) <= MAX_DAYS;
  const update = (next: DateRange) => {
    setDraft(next);
    if (next.start && next.end && valid(next)) onChange(next);
  };
  const invalid = Boolean(draft.start && draft.end) && !valid(draft);

  return (
    <div className="pointer-events-auto mt-4 flex flex-wrap items-center justify-center gap-2">
      <span className="font-display text-[10px] tracking-[0.19em] text-ash uppercase [text-shadow:0_1px_10px_rgba(0,0,0,0.9)]">
        Tide window
      </span>
      <label className="sr-only" htmlFor="range-start">
        Start date
      </label>
      <input
        id="range-start"
        type="date"
        value={draft.start}
        disabled={disabled}
        onChange={(e) => update({ ...draft, start: e.target.value })}
        className={input}
      />
      <span aria-hidden="true" className="text-ash">
        –
      </span>
      <label className="sr-only" htmlFor="range-end">
        End date
      </label>
      <input
        id="range-end"
        type="date"
        value={draft.end}
        disabled={disabled}
        onChange={(e) => update({ ...draft, end: e.target.value })}
        className={input}
      />
      {!isDefaultRange(range) && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => update(DEFAULT_RANGE)}
          className="h-9 cursor-pointer border border-mist/35 bg-void/85 px-3 font-display text-[10px] tracking-[0.15em] text-mist uppercase hover:border-mist disabled:opacity-40"
        >
          Christmas week
        </button>
      )}
      {invalid && (
        <p role="alert" className="w-full text-center text-xs font-light text-flood">
          Pick an end date on or after the start, at most {MAX_DAYS} days later.
        </p>
      )}
    </div>
  );
}
