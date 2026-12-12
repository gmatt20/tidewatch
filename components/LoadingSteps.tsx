"use client";

import { useEffect, useState } from "react";

const STEPS = [
  "Locating your street…",
  "Checking NOAA tides…",
  "Searching city updates…",
  "Writing your plan…",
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
    <section aria-live="polite" className="mx-auto max-w-md px-4 py-20">
      <ol className="space-y-4">
        {STEPS.map((label, i) => {
          const done = i < step;
          const active = i === step;
          return (
            <li
              key={label}
              className={`flex items-center gap-3 font-ui transition-opacity ${i > step ? "opacity-35" : ""}`}
            >
              <span
                aria-hidden="true"
                className={`grid size-6 place-items-center rounded-full text-xs ${
                  done ? "bg-primary text-on-primary" : "bg-lavender text-ink-secondary"
                }`}
              >
                {done ? "✓" : active ? <span className="size-2 animate-pulse rounded-full bg-primary" /> : i + 1}
              </span>
              <span className={active ? "text-ink" : "text-ink-secondary"}>{label}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
