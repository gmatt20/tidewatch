"use client";

import { useState, type FormEvent } from "react";

export const DEMO_ADDRESSES = [
  { label: "Balboa Island", address: "123 Marine Ave, Newport Beach, CA 92662" },
  { label: "Balboa Peninsula", address: "600 E Balboa Blvd, Newport Beach, CA 92661" },
  { label: "Corona del Mar bluffs", address: "2900 Ocean Blvd, Corona del Mar, CA 92625" },
];

export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2 font-heading text-on-dark">
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6 text-periwinkle">
        <path
          d="M2 15c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 19c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M12 3v7m0 0-3-3m3 3 3-3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      TideWatch
    </span>
  );
}

export function Hero({ busy, onSubmit }: { busy: boolean; onSubmit: (address: string) => void }) {
  const [address, setAddress] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = address.trim();
    if (trimmed && !busy) onSubmit(trimmed);
  };

  const pick = (demo: string) => {
    setAddress(demo);
    if (!busy) onSubmit(demo);
  };

  return (
    <header className="relative overflow-hidden bg-night text-on-dark">
      {/* Decorative glow, like light on night water. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-48 left-1/2 h-[28rem] w-[56rem] -translate-x-1/2 rounded-full bg-periwinkle/15 blur-3xl"
      />

      <nav className="relative mx-auto flex h-18 max-w-6xl items-center justify-between px-4 sm:px-8">
        <Wordmark />
        <span className="hidden font-ui text-sm text-fog sm:inline">Newport Beach · Dec 22–26, 2026</span>
      </nav>

      <div className="relative mx-auto max-w-3xl px-4 pt-14 pb-20 text-center sm:pt-20 sm:pb-28">
        <p className="font-ui text-sm tracking-[0.28px] text-fog uppercase">Christmas-week king tide</p>
        <h1 className="mt-4 font-heading text-[clamp(2.25rem,6vw,3.25rem)] leading-[1.1] tracking-[0.01em]">
          What will the king tide do to <span className="text-periwinkle">your</span> street?
        </h1>
        <p className="mx-auto mt-5 max-w-xl font-text text-lg leading-[1.35] text-fog">
          Enter a Newport Beach address to see how the Dec 22–26 high tides compare with your street, and get a
          sourced plan to get ready.
        </p>

        <form
          onSubmit={submit}
          className="mx-auto mt-10 flex max-w-xl flex-col gap-2 rounded-xl bg-surface p-1.5 sm:flex-row sm:rounded-full"
        >
          <label htmlFor="address" className="sr-only">
            Street address
          </label>
          <input
            id="address"
            type="text"
            autoComplete="street-address"
            placeholder="123 Marine Ave, Newport Beach"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="h-11.5 min-w-0 flex-1 rounded-xl bg-transparent px-5 font-ui text-ink placeholder:text-slate focus-visible:outline-offset-0 sm:rounded-full"
          />
          <button
            type="submit"
            disabled={busy || !address.trim()}
            className="h-11.5 shrink-0 cursor-pointer rounded-xl bg-primary px-6 font-ui text-on-primary transition-opacity disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? "Checking…" : "Check my street"}
          </button>
        </form>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <span className="font-ui text-sm text-fog">Try:</span>
          {DEMO_ADDRESSES.map((demo) => (
            <button
              key={demo.label}
              type="button"
              disabled={busy}
              onClick={() => pick(demo.address)}
              className="h-10 cursor-pointer rounded-pill bg-periwinkle/20 px-5 font-ui text-sm text-on-dark transition-colors hover:bg-periwinkle/30 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {demo.label}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}
