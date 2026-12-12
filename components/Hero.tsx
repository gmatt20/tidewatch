"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { isDefaultRange, rangeLabel, type DateRange } from "@/lib/range";
import { RangePicker } from "./RangePicker";

export const DEMO_ADDRESSES = [
  {
    id: "balboa-island",
    label: "Balboa Island",
    address: "123 Marine Ave, Newport Beach, CA 92662",
    lat: 33.604785,
    lon: -117.889857,
  },
  {
    id: "balboa-peninsula",
    label: "Balboa Peninsula",
    address: "600 E Balboa Blvd, Newport Beach, CA 92661",
    lat: 33.602573,
    lon: -117.900896,
  },
  {
    id: "corona-del-mar",
    label: "Corona del Mar bluffs",
    address: "2900 Ocean Blvd, Corona del Mar, CA 92625",
    lat: 33.595296,
    lon: -117.87695,
  },
];

export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-3 font-display text-[13px] font-semibold tracking-[0.19em] text-mist uppercase">
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5">
        <path
          d="M2 15c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 19c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M12 3v7m0 0-3-3m3 3 3-3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="square"
        />
      </svg>
      TideWatch
    </span>
  );
}

const ghost =
  "h-12 cursor-pointer border border-mist/80 bg-void/85 px-6 font-display text-[12px] font-medium tracking-[0.15em] text-mist uppercase transition-colors hover:bg-mist hover:text-void disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-mist";

/**
 * Full-screen void hero. `backdrop` is the 3D city; `dock` sits at the bottom
 * (the city timeline). The text layer lets pointer events through to the scene.
 */
export function Hero({
  busy,
  onSubmit,
  backdrop,
  dock,
  range,
  onRangeChange,
}: {
  busy: boolean;
  range: DateRange;
  onRangeChange: (range: DateRange) => void;
  onSubmit: (address: string, demoId?: string) => void;
  backdrop?: ReactNode;
  dock?: ReactNode;
}) {
  const [address, setAddress] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = address.trim();
    if (trimmed && !busy) onSubmit(trimmed);
  };

  const pick = (demo: (typeof DEMO_ADDRESSES)[number]) => {
    setAddress(demo.address);
    if (!busy) onSubmit(demo.address, demo.id);
  };

  return (
    <header className="relative flex min-h-[100svh] flex-col overflow-hidden bg-void text-mist">
      <div className="absolute inset-0">{backdrop}</div>
      {/* Darkens the top and bottom of the scene so the text stays readable. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(0,0,0,0.9)_0%,rgba(0,0,0,0.7)_35%,rgba(0,0,0,0.45)_55%,rgba(0,0,0,0.15)_65%,rgba(0,0,0,0.7)_82%,rgba(0,0,0,0.95)_100%)]"
      />

      <div className="pointer-events-none relative flex flex-1 flex-col">
        <nav className="pointer-events-auto flex items-center justify-between px-4 py-6 sm:px-8">
          <Wordmark />
          <span className="hidden font-display text-[11px] tracking-[0.19em] text-ash uppercase sm:inline">
            Newport Beach · {rangeLabel(range).replaceAll("-", "–")}
          </span>
        </nav>

        <div className="mx-auto mt-[6vh] w-full max-w-4xl px-4 text-center">
          <p className="font-display text-[11px] tracking-[0.25em] text-ash uppercase">
            {isDefaultRange(range) ? "The Christmas-week king tide" : `High tides · ${rangeLabel(range).replaceAll("-", "–")}`}
          </p>
          <h1 className="mt-5 font-display text-[clamp(1.6rem,4.6vw,3.1rem)] leading-[1.15] font-extralight tracking-[0.067em] uppercase">
            What will the king tide do to your street?
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-[15px] leading-relaxed font-light text-mist [text-shadow:0_1px_14px_rgba(0,0,0,0.95)]">
            Scrub the week below. Red blocks are ground that sits below the water line, held dry only by
            seawalls and pumps.
          </p>

          <form onSubmit={submit} className="pointer-events-auto mx-auto mt-8 flex max-w-xl flex-col gap-2 sm:flex-row">
            <label htmlFor="address" className="sr-only">
              Street address
            </label>
            <input
              id="address"
              type="text"
              autoComplete="street-address"
              placeholder="Your Newport Beach address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="h-12 min-w-0 flex-1 border border-mist/40 bg-void/85 px-4 text-[15px] font-light text-mist backdrop-blur-sm placeholder:text-ash/60 focus-visible:border-mist focus-visible:outline-none"
            />
            <button type="submit" disabled={busy || !address.trim()} className={ghost}>
              {busy ? "Checking…" : "Check my street"}
            </button>
          </form>

          <div className="pointer-events-auto mt-4 flex flex-wrap items-center justify-center gap-2">
            {DEMO_ADDRESSES.map((demo) => (
              <button
                key={demo.id}
                type="button"
                disabled={busy}
                onClick={() => pick(demo)}
                className="h-9 cursor-pointer border border-mist/35 bg-void/85 px-4 font-display text-[10px] tracking-[0.18em] text-mist uppercase transition-colors hover:border-mist hover:text-mist disabled:cursor-not-allowed disabled:opacity-40"
              >
                {demo.label}
              </button>
            ))}
          </div>

          <RangePicker range={range} disabled={busy} onChange={onRangeChange} />
        </div>

        {/* A solid backing so the readout stays legible over bright buildings. */}
        <div className="pointer-events-auto mt-auto border-t border-mist/15 bg-void/80 px-4 pt-4 pb-6 backdrop-blur-md sm:px-8">
          {dock}
        </div>
      </div>
    </header>
  );
}
