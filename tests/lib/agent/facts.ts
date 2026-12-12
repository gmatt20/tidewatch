import { mockBriefing } from "@/lib/mock";
import type { Facts, RiskLevel } from "@/lib/types";

/** Well before the king tides, so every deadline is still ahead. */
export const NOW = new Date("2026-12-12T12:00:00-08:00");

/** Balboa Island facts: street 6.6 ft, expected peak 8.1 ft on Dec 24 at 8:26 AM. */
export function islandFacts(): Facts {
  const { location, elevation, seawall, tides, risk, alerts } = structuredClone(mockBriefing);
  return { location, elevation, seawall, tides, risk, alerts };
}

/** The same tides against another street height, with the risk level set by hand. */
export function factsFor(streetFt: number, level: RiskLevel): Facts {
  const facts = islandFacts();
  facts.elevation.streetFt = streetFt;
  facts.seawall = { heightFt: null, approximate: true, note: "Unknown.", sourceUrl: null };
  facts.risk = {
    ...facts.risk,
    level,
    marginFt: facts.risk.peak.expectedFt - streetFt,
    wallOvertopped: null,
  };
  return facts;
}
