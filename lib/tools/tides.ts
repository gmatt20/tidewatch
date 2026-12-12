/**
 * King tide predictions for Dec 22-26, 2026 at Newport Bay Entrance, in feet
 * NAVD88, with the harbor offset applied to each day's peak.
 */
import { Tides, type Offset, type Peak } from "../types";
import { BriefingError } from "../errors";
import { getMllwToNavd88Ft, getPredictionsMllw, STATION_ID, type Prediction } from "./datums";
import { getHarborOffset } from "./offset";

const BEGIN = "20261222";
const END = "20261226";
const CACHE_MS = 6 * 60 * 60_000;

interface Predictions {
  mllwToNavd88Ft: number;
  series: Prediction[];
  hilo: Prediction[];
}

let cached: { at: number; predictions: Promise<Predictions> } | null = null;

/** Forget the cached predictions. For tests. */
export function clearTidesCache() {
  cached = null;
}

/** Datums and predictions change slowly: fetch them at most every 6 hours. */
function getPredictions(): Promise<Predictions> {
  const now = Date.now();
  if (cached && now - cached.at < CACHE_MS) return cached.predictions;
  const entry = {
    at: now,
    predictions: Promise.all([
      getMllwToNavd88Ft(),
      getPredictionsMllw(BEGIN, END, "6"),
      getPredictionsMllw(BEGIN, END, "hilo"),
    ]).then(([mllwToNavd88Ft, series, hilo]) => ({ mllwToNavd88Ft, series, hilo })),
  };
  cached = entry;
  entry.predictions.catch(() => {
    if (cached === entry) cached = null;
  });
  return entry.predictions;
}

/** Dec 22-26 predictions with the harbor offset applied to each daily peak. */
export const getTides: () => Promise<Tides> = async () => {
  // The offset never throws; it falls back to a fixed value instead.
  const [{ mllwToNavd88Ft, series, hilo }, offset] = await Promise.all([
    getPredictions(),
    getHarborOffset(),
  ]);
  const toNavd88 = (mllwFt: number) => mllwFt + mllwToNavd88Ft;

  const result = Tides.safeParse({
    stationId: STATION_ID,
    datum: "NAVD88",
    mllwToNavd88Ft,
    offset,
    series: series.map((p) => ({ t: p.t, predictedFt: toNavd88(p.mllwFt) })),
    peaks: dailyPeaks(hilo).map((p) => peak(p.t, toNavd88(p.mllwFt), offset)),
  });
  if (!result.success) {
    throw new BriefingError(
      "DATA_UNAVAILABLE",
      "NOAA tide predictions are unavailable right now. Please try again in a few minutes.",
    );
  }
  return result.data;
};

/** The highest high tide of each day, in date order. Uses hi/lo times, which are exact. */
function dailyPeaks(hilo: Prediction[]): Prediction[] {
  const byDay = new Map<string, Prediction>();
  for (const p of hilo) {
    if (p.type !== "H") continue;
    const best = byDay.get(p.day);
    if (!best || p.mllwFt > best.mllwFt) byDay.set(p.day, p);
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
}

function peak(t: string, predictedFt: number, offset: Offset): Peak {
  return {
    t,
    predictedFt,
    expectedFt: predictedFt + offset.expectedFt,
    worstCaseFt: predictedFt + offset.worstCaseFt,
  };
}
