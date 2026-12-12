import type { Briefing, RiskLevel } from "@/lib/types";
import { ft, marginPhrase, pacificTime } from "./format";

const LEVEL: Record<RiskLevel, { label: string; className: string }> = {
  high: { label: "High risk", className: "border-flood text-flood" },
  watch: { label: "Watch", className: "border-mist text-mist" },
  low: { label: "Low risk", className: "border-mist/40 text-ash" },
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
    <div className="border border-mist/20 p-6 sm:p-10">
      <span
        className={`inline-flex h-8 items-center border px-3 font-display text-[10px] tracking-[0.19em] uppercase ${level.className}`}
      >
        {level.label}
      </span>

      <p className="mt-6 font-display text-[clamp(1.4rem,3.4vw,2.4rem)] leading-[1.2] font-extralight tracking-[0.06em] uppercase">
        Peak water {marginPhrase(risk.marginFt)}
      </p>
      <p className="mt-4 max-w-3xl text-lg leading-relaxed font-light text-ash">
        About {ft(risk.peak.expectedFt)} expected on {pacificTime(risk.peak.t)}.{" "}
        {wallLine(risk.wallOvertopped, seawall.heightFt)}
      </p>

      {risk.reasons.length > 0 && (
        <ul className="mt-6 space-y-2 border-t border-mist/15 pt-6 font-light text-ash">
          {risk.reasons.map((reason) => (
            <li key={reason} className="flex gap-3">
              <span aria-hidden="true" className="text-mist/50">
                —
              </span>
              {reason}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
