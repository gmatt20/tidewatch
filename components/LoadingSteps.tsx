"use client";

import { useEffect, useState } from "react";

const STEPS = [
  "Locating your street",
  "Checking NOAA tides",
  "Searching city updates",
  "Writing your plan",
];
const STEP_MS = 1800;

/** Steps through the agent's stages on a timer, holding on the last one. */
export function LoadingSteps() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), STEP_MS);
    return () => clearInterval(id);
  }, []);

  return (
    <section aria-live="polite" className="mx-auto max-w-md px-4 py-24">
      <ol className="space-y-5">
        {STEPS.map((label, i) => {
          const done = i < step;
          const active = i === step;
          return (
            <li
              key={label}
              className={`flex items-center gap-4 font-display text-[11px] tracking-[0.19em] uppercase transition-opacity duration-500 ${
                i > step ? "opacity-25" : ""
              }`}
            >
              <span
                aria-hidden="true"
                className={`grid size-6 place-items-center border text-[9px] ${
                  done ? "border-mist bg-mist text-void" : "border-mist/40 text-ash"
                }`}
              >
                {done ? "✓" : active ? <span className="size-1.5 animate-pulse bg-water" /> : i + 1}
              </span>
              <span className={active ? "text-mist" : "text-ash"}>
                {label}
                {active && "…"}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
