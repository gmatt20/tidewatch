/**
 * How far Newport Harbor is running above the predicted tide, from the BYBC1
 * harbor gauge. Station 9410580 has no live readings, so this is the only
 * measured water level we have.
 */
import type { Offset } from "../types";
import { fetchText } from "../http";
import { addDays, getPredictionsMllw, pacificDay, pacificMidnight } from "./datums";

const GAUGE_URL = "https://mesonet.agron.iastate.edu/cgi-bin/request/hads.py";
/** A page residents can open. The CSV endpoint above is for code. */
const GAUGE_PAGE_URL =
  "https://mesonet.agron.iastate.edu/sites/site.php?station=BYBC1&network=CA_DCP";

/** The city's El Niño scenario: water 22 inches above predictions. */
export const WORST_CASE_FT = 22 / 12;
export const WORST_CASE_SOURCE_URL =
  "https://www.newportbeachca.gov/trending/community-issues/el-ni-o";

/** Measured from BYBC1 over Dec 5-11, 2026. Used when the gauge can't be read. */
export const FALLBACK_EXPECTED_FT = 1.15;
const FALLBACK_NOTE =
  "Live harbor readings were unavailable, so this uses 1.15 ft, how far high tides in Newport Harbor ran above predictions from Dec 5 to 11 (measured Dec 12, 2026).";

const WINDOW_DAYS = 7;
const MIN_READINGS_PER_DAY = 200;
const MIN_DAYS = 3;
const CACHE_MS = 30 * 60_000;

const FALLBACK: Offset = {
  expectedFt: FALLBACK_EXPECTED_FT,
  worstCaseFt: WORST_CASE_FT,
  basis: "fallback",
  daysUsed: 0,
  note: FALLBACK_NOTE,
  sourceUrl: GAUGE_PAGE_URL,
};

let cached: { key: string; at: number; offset: Promise<Offset> } | null = null;

/** Forget the cached offset. For tests. */
export function clearOffsetCache() {
  cached = null;
}

/** How far the harbor is running above predictions. Falls back instead of throwing. */
export const getHarborOffset: () => Promise<Offset> = async () => {
  const now = Date.now();
  const today = pacificDay(new Date(now));
  if (cached && cached.key === today && now - cached.at < CACHE_MS) return cached.offset;

  const entry = { key: today, at: now, offset: measureOffset(today) };
  cached = entry;
  const offset = await entry.offset;
  // Keep only gauge results, so the next request tries the gauge again.
  if (offset.basis === "fallback" && cached === entry) cached = null;
  return offset;
};

async function measureOffset(today: string): Promise<Offset> {
  const days = Array.from({ length: WINDOW_DAYS }, (_, i) => addDays(today, i - WINDOW_DAYS));
  const compact = (day: string) => day.replaceAll("-", "");
  const utcMinute = (date: Date) => date.toISOString().slice(0, 16) + "Z";
  const params = new URLSearchParams({
    stations: "BYBC1",
    network: "CA_DCP",
    sts: utcMinute(pacificMidnight(days[0])),
    ets: utcMinute(pacificMidnight(today)),
    what: "txt",
    delim: "comma",
  });

  try {
    const [csv, predictions] = await Promise.all([
      fetchText(`${GAUGE_URL}?${params}`),
      getPredictionsMllw(compact(days[0]), compact(days.at(-1)!), "hilo"),
    ]);

    const observed = maxByDay(parseGauge(csv));
    const predicted = maxByDay(predictions.map((p) => ({ day: p.day, ft: p.mllwFt })));

    // Only the window's days count, so today's partial readings are ignored.
    const used = days.filter(
      (day) => (observed.get(day)?.count ?? 0) >= MIN_READINGS_PER_DAY && predicted.has(day),
    );
    if (used.length < MIN_DAYS) return FALLBACK;

    // Both are MLLW feet, so the difference needs no datum conversion.
    const differences = used.map((day) => observed.get(day)!.max - predicted.get(day)!.max);
    const expectedFt = differences.reduce((a, b) => a + b, 0) / differences.length;
    return {
      expectedFt,
      worstCaseFt: WORST_CASE_FT,
      basis: "harbor-gauge",
      daysUsed: used.length,
      note: `High tides in Newport Harbor averaged ${expectedFt.toFixed(2)} ft above predictions from ${shortDate(used[0])} to ${shortDate(used.at(-1)!)}.`,
      sourceUrl: GAUGE_PAGE_URL,
    };
  } catch {
    return FALLBACK;
  }
}

/**
 * Water level readings (`HMIRGZZ`, about MLLW) from the gauge CSV, on their
 * Pacific day. Blank, "M" and other non-numeric values are skipped. Throws when
 * the header is missing, as in the service's "no results" reply.
 */
function parseGauge(csv: string): { day: string; ft: number }[] {
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  const columns = header.split(",");
  const timeAt = columns.indexOf("utc_valid");
  const levelAt = columns.indexOf("HMIRGZZ");
  if (timeAt < 0 || levelAt < 0) throw new Error("Unexpected gauge response");

  const readings: { day: string; ft: number }[] = [];
  for (const row of rows) {
    const cells = row.split(",");
    const level = cells[levelAt]?.trim();
    const time = cells[timeAt]?.trim();
    if (!level || !time || !/^-?\d+(\.\d+)?$/.test(level)) continue;
    const instant = new Date(time.replace(" ", "T") + "Z");
    if (Number.isNaN(instant.getTime())) continue;
    readings.push({ day: pacificDay(instant), ft: Number(level) });
  }
  return readings;
}

function maxByDay(values: { day: string; ft: number }[]) {
  const byDay = new Map<string, { max: number; count: number }>();
  for (const { day, ft } of values) {
    const entry = byDay.get(day);
    if (entry) {
      entry.max = Math.max(entry.max, ft);
      entry.count += 1;
    } else {
      byDay.set(day, { max: ft, count: 1 });
    }
  }
  return byDay;
}

const shortDate = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
