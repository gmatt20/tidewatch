import type { Elevation, Peak, Risk, RiskLevel, Seawall, Tides } from "./types";

/** An expected peak this close below the street still counts as "watch". */
const WATCH_MARGIN_FT = 1;

const timeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const round = (ft: number) => Math.round(ft * 10) / 10;
const feet = (ft: number) => `${round(ft).toFixed(1)} ft`;

/** Where a water height sits against the street, such as "about 1.5 ft above your street". */
function againstStreet(waterFt: number, streetFt: number): string {
  const gap = waterFt - streetFt;
  if (round(gap) === 0) return "about level with your street";
  return `about ${feet(Math.abs(gap))} ${gap > 0 ? "above" : "below"} your street`;
}

function wallReason(peak: Peak, wallFt: number | null): string {
  if (wallFt === null) {
    return "We don't have a confirmed seawall height for this area, so don't count on a wall to keep water out.";
  }
  const wall = `the nearby seawall (roughly ${feet(wallFt)})`;
  if (peak.expectedFt >= wallFt) return `The expected peak could go over ${wall}.`;
  if (peak.worstCaseFt >= wallFt) {
    return `The expected peak is below ${wall}, but the worst case could go over it.`;
  }
  return `The expected peak is below ${wall}, but water can still come up through drains or gaps.`;
}

/** Risk level from the expected peak. A seawall never lowers it. */
export function assessRisk(elevation: Elevation, tides: Tides, seawall: Seawall): Risk {
  const { streetFt } = elevation;
  const peak = tides.peaks.reduce((a, b) => (b.expectedFt > a.expectedFt ? b : a));
  const marginFt = peak.expectedFt - streetFt;
  const wallOvertopped = seawall.heightFt === null ? null : peak.expectedFt >= seawall.heightFt;

  let level: RiskLevel = "low";
  if (marginFt >= 0) level = "high";
  else if (peak.worstCaseFt >= streetFt || marginFt >= -WATCH_MARGIN_FT || wallOvertopped) {
    level = "watch";
  }

  const reasons = [
    `Water is expected to peak near ${feet(peak.expectedFt)} on ${timeFormat.format(new Date(peak.t))}, ` +
      `${againstStreet(peak.expectedFt, streetFt)} (${feet(streetFt)}).`,
  ];
  if (level !== "high") {
    reasons.push(
      `In the city's worst-case scenario, it could reach about ${feet(peak.worstCaseFt)}, ` +
        `${againstStreet(peak.worstCaseFt, streetFt)}.`,
    );
  }
  if (level !== "low") reasons.push(wallReason(peak, seawall.heightFt));

  const offsetFt = tides.offset.expectedFt;
  if (round(offsetFt) !== 0) {
    reasons.push(
      `Recent high tides have averaged about ${feet(Math.abs(offsetFt))} ` +
        `${offsetFt > 0 ? "above" : "below"} predictions.`,
    );
  }

  return { level, peak, marginFt, wallOvertopped, reasons };
}
