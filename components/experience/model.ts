/**
 * Pure tide math for the interactive views. Heights are feet NAVD88, times are
 * epoch ms. Round only for display.
 */
import type { Briefing } from "@/lib/types";

export type TidePoint = { ms: number; ft: number };

/** Which extra water to add on top of the NOAA prediction. */
export type Scenario = "predicted" | "expected" | "worst" | "custom";

export const SCENARIO_LABEL: Record<Scenario, string> = {
  predicted: "NOAA prediction",
  expected: "Expected",
  worst: "Worst case",
  custom: "What if…",
};

export const CUSTOM_EXTRA_MAX_FT = 4;

export const toPoints = (briefing: Briefing): TidePoint[] =>
  briefing.tides.series.map((p) => ({ ms: Date.parse(p.t), ft: p.predictedFt }));

/** Extra feet of water for a scenario. */
export const extraFor = (scenario: Scenario, offset: Briefing["tides"]["offset"], customExtraFt: number) =>
  scenario === "predicted"
    ? 0
    : scenario === "expected"
      ? offset.expectedFt
      : scenario === "worst"
        ? offset.worstCaseFt
        : customExtraFt;

/** Predicted tide at `ms`, smoothly interpolated (Catmull-Rom) and clamped to the series. */
export function predictedAt(points: readonly TidePoint[], ms: number): number {
  const n = points.length;
  if (ms <= points[0].ms) return points[0].ft;
  if (ms >= points[n - 1].ms) return points[n - 1].ft;

  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].ms <= ms) lo = mid;
    else hi = mid;
  }

  const p0 = points[Math.max(0, lo - 1)].ft;
  const p1 = points[lo].ft;
  const p2 = points[hi].ft;
  const p3 = points[Math.min(n - 1, hi + 1)].ft;
  const t = (ms - points[lo].ms) / (points[hi].ms - points[lo].ms);
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export type WaterStatus = {
  levelFt: number;
  /** Water minus street. Positive means above the street. */
  vsStreetFt: number;
  /** Water minus wall top, or null when the wall height is unknown. */
  vsWallFt: number | null;
  state: "below-street" | "above-street" | "over-wall";
  /** "0.4 ft below your street", "0.3 ft over the wall". */
  label: string;
};

export function waterStatus(levelFt: number, streetFt: number, wallFt: number | null): WaterStatus {
  const vsStreetFt = levelFt - streetFt;
  const vsWallFt = wallFt === null ? null : levelFt - wallFt;
  if (vsWallFt !== null && vsWallFt > 0) {
    return { levelFt, vsStreetFt, vsWallFt, state: "over-wall", label: `${vsWallFt.toFixed(1)} ft over the wall` };
  }
  if (vsStreetFt > 0) {
    return {
      levelFt,
      vsStreetFt,
      vsWallFt,
      state: "above-street",
      label: `${vsStreetFt.toFixed(1)} ft above your street`,
    };
  }
  return {
    levelFt,
    vsStreetFt,
    vsWallFt,
    state: "below-street",
    label: `${Math.abs(vsStreetFt).toFixed(1)} ft below your street`,
  };
}

/** Total minutes the water (prediction + extra) is above `thresholdFt`. */
export function minutesAbove(points: readonly TidePoint[], thresholdFt: number, extraFt: number, stepMin = 5): number {
  const start = points[0].ms;
  const end = points[points.length - 1].ms;
  const step = stepMin * 60_000;
  let minutes = 0;
  for (let ms = start; ms < end; ms += step) {
    if (predictedAt(points, ms) + extraFt > thresholdFt) minutes += stepMin;
  }
  return minutes;
}

/** Sun elevation in degrees (NOAA approximation), for sky and lighting. */
export function sunElevationDeg(ms: number, lat: number, lon: number): number {
  const rad = Math.PI / 180;
  const d = ms / 86_400_000 - 10_957.5; // days since J2000
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const hourAngle = ((gmst * 15 + lon) * rad - ra) % (2 * Math.PI);
  const elev = Math.asin(
    Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(hourAngle),
  );
  return elev / rad;
}

/** A stretch of time, in epoch ms. */
export type Span = { startMs: number; endMs: number };

/**
 * Stretches when the water (prediction + extra) is above `thresholdFt`, sampled
 * like `minutesAbove`, so the span lengths add up to the same total.
 */
export function spansAbove(points: readonly TidePoint[], thresholdFt: number, extraFt: number, stepMin = 5): Span[] {
  const pts = points as TidePoint[];
  const start = pts[0].ms;
  const end = pts[pts.length - 1].ms;
  const step = stepMin * 60_000;
  const spans: Span[] = [];
  let open: Span | null = null;
  for (let ms = start; ms < end; ms += step) {
    if (predictedAt(pts, ms) + extraFt > thresholdFt) {
      if (open) open.endMs = ms + step;
      else spans.push((open = { startMs: ms, endMs: ms + step }));
    } else {
      open = null;
    }
  }
  return spans;
}

/** Highest predicted tide in the series, sampled finely so the smooth curve's peak counts. */
export function maxPredicted(points: readonly TidePoint[], stepMin = 5): number {
  const pts = points as TidePoint[];
  let max = -Infinity;
  for (let ms = pts[0].ms; ms <= pts[pts.length - 1].ms; ms += stepMin * 60_000) {
    max = Math.max(max, predictedAt(pts, ms));
  }
  return Math.max(max, ...pts.map((p) => p.ft));
}

/** `n` evenly spaced samples of the smooth predicted curve, first to last point. */
export function sampleSeries(points: readonly TidePoint[], n: number): TidePoint[] {
  const pts = points as TidePoint[];
  const start = pts[0].ms;
  const span = pts[pts.length - 1].ms - start;
  const count = Math.max(2, Math.round(n));
  return Array.from({ length: count }, (_, i) => {
    const ms = start + (span * i) / (count - 1);
    return { ms, ft: predictedAt(pts, ms) };
  });
}

/** "3 h 20 m", "40 m", "2 h". Rounds to whole minutes. */
export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} m`;
  return m === 0 ? `${h} h` : `${h} h ${m} m`;
}
