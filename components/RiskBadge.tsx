import type { Briefing, RiskLevel } from "@/lib/types";
import { ft, marginPhrase, pacificTime } from "./format";

const LEVEL: Record<RiskLevel, { label: string; className: string }> = {
  high: { label: "High risk", className: "bg-risk-high/10 text-risk-high" },
  watch: { label: "Watch", className: "bg-risk-watch/10 text-risk-watch" },
  low: { label: "Low risk", className: "bg-risk-low/10 text-risk-low" },
};

const wallLine = (wallOvertopped: boolean | null, heightFt: number | null) => {
  if (wallOvertopped === null || heightFt === null) return "We don't know your seawall's height.";
  return wallOvertopped
    ? `Water could top the seawall (about ${ft(heightFt)}, approximate).`
    : `Expected to stay below the seawall (about ${ft(heightFt)}, approximate).`;
};

export function RiskBadge({ briefing }: { briefing: Briefing }) {
  const { risk, seawall } = briefing;
  const level = LEVEL[risk.level];

  return (
    <div className="rounded-md bg-lavender p-6 sm:p-8">
      <span className={`inline-flex h-8 items-center gap-2 rounded-pill px-4 font-ui text-sm ${level.className}`}>
        <span aria-hidden="true" className="size-2 rounded-full bg-current" />
        {level.label}
      </span>

      <p className="mt-5 font-heading text-[clamp(1.75rem,4vw,2.625rem)] leading-[1.15] tracking-[0.42px]">
        Peak water {marginPhrase(risk.marginFt)}
      </p>
      <p className="mt-3 font-text text-lg leading-[1.35] text-ink-secondary">
        About {ft(risk.peak.expectedFt)} expected on {pacificTime(risk.peak.t)}. {wallLine(risk.wallOvertopped, seawall.heightFt)}
      </p>

      {risk.reasons.length > 0 && (
        <ul className="mt-5 space-y-1.5 font-text text-ink-secondary">
          {risk.reasons.map((reason) => (
            <li key={reason} className="flex gap-2">
              <span aria-hidden="true">·</span>
              {reason}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
