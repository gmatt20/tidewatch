/**
 * NOAA CO-OPS station 9410580, Newport Bay Entrance: its datums, its tide
 * predictions (in MLLW feet), and Pacific-time helpers for both.
 *
 * The station closed in 1994, so it has predictions but no live readings.
 * Live readings come from the BYBC1 harbor gauge in `offset.ts`.
 */
import { z } from "zod";
import { BriefingError } from "../errors";
import { fetchJson } from "../http";

export const STATION_ID = "9410580";

const DATUMS_URL = `https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/${STATION_ID}/datums.json?units=english`;
const PREDICTIONS_URL = "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter";

/** The error for when NOAA tide data can't be fetched or read. */
export const unavailable = () =>
  new BriefingError(
    "DATA_UNAVAILABLE",
    "NOAA tide predictions are unavailable right now. Please try again in a few minutes.",
  );

const DatumsResponse = z.object({
  units: z.literal("feet"),
  datums: z.array(z.object({ name: z.string(), value: z.number() })),
});

/** Feet to add to a height in MLLW to get NAVD88, from NOAA station datums. */
export const getMllwToNavd88Ft: () => Promise<number> = async () => {
  let body: unknown;
  try {
    body = await fetchJson(DATUMS_URL);
  } catch {
    throw unavailable();
  }
  const parsed = DatumsResponse.safeParse(body);
  if (!parsed.success) throw unavailable();
  const value = (name: string) => parsed.data.datums.find((d) => d.name === name)?.value;
  const mllw = value("MLLW");
  const navd88 = value("NAVD88");
  if (mllw === undefined || navd88 === undefined) throw unavailable();
  // Both are heights above the station datum, so a height measured from MLLW
  // becomes a height from NAVD88 by adding (MLLW - NAVD88).
  return mllw - navd88;
};

export interface Prediction {
  /** ISO 8601 with the Pacific offset. */
  t: string;
  /** Pacific calendar day, YYYY-MM-DD. */
  day: string;
  mllwFt: number;
  /** Only in hi/lo predictions. */
  type?: "H" | "L";
}

const PredictionsResponse = z.object({
  predictions: z
    .array(
      z.object({
        t: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/),
        v: z.string().regex(/^-?\d+(\.\d+)?$/),
        type: z.enum(["H", "L"]).optional(),
      }),
    )
    .min(1),
});

/**
 * Tide predictions for station 9410580 in MLLW feet.
 * `begin` and `end` are YYYYMMDD Pacific dates, both included.
 */
export async function getPredictionsMllw(
  begin: string,
  end: string,
  interval: "6" | "hilo",
): Promise<Prediction[]> {
  const params = new URLSearchParams({
    begin_date: begin,
    end_date: end,
    station: STATION_ID,
    product: "predictions",
    datum: "MLLW",
    time_zone: "lst_ldt",
    units: "english",
    format: "json",
    interval,
  });
  let body: unknown;
  try {
    body = await fetchJson(`${PREDICTIONS_URL}?${params}`);
  } catch {
    throw unavailable();
  }
  // NOAA reports errors as `{ error: { message } }` with HTTP 200.
  const parsed = PredictionsResponse.safeParse(body);
  if (!parsed.success) throw unavailable();
  return parsed.data.predictions.map((p) => ({
    t: pacificLocalToIso(p.t),
    day: p.t.slice(0, 10),
    mllwFt: Number(p.v),
    ...(p.type && { type: p.type }),
  }));
}

const PACIFIC = "America/Los_Angeles";
const HOUR_MS = 3_600_000;

const dayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: PACIFIC,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const offsetFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: PACIFIC,
  timeZoneName: "longOffset",
});

/** The Pacific UTC offset at an instant, as "-08:00" or "-07:00". */
function pacificOffsetAt(instant: number): string {
  const name = offsetFormat.formatToParts(instant).find((p) => p.type === "timeZoneName")!.value;
  return name.replace("GMT", "") || "+00:00";
}

const offsetHours = (offset: string) => Number(offset.slice(0, 3));

/** "2026-12-24 08:26" (Pacific wall clock) -> "2026-12-24T08:26:00-08:00". */
export function pacificLocalToIso(local: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(local);
  if (!match) throw new Error(`Not a local time: ${local}`);
  const [, y, mo, d, h, mi] = match;
  const wallClockAsUtc = Date.UTC(+y, +mo - 1, +d, +h, +mi);
  // Guess standard time, then correct if that instant falls in daylight time.
  let offset = pacificOffsetAt(wallClockAsUtc + 8 * HOUR_MS);
  offset = pacificOffsetAt(wallClockAsUtc - offsetHours(offset) * HOUR_MS);
  return `${y}-${mo}-${d}T${h}:${mi}:00${offset}`;
}

/** The Pacific calendar day of an instant, YYYY-MM-DD. */
export function pacificDay(instant: Date): string {
  return dayFormat.format(instant);
}

/** The instant a Pacific calendar day starts. */
export function pacificMidnight(day: string): Date {
  return new Date(pacificLocalToIso(`${day} 00:00`));
}

/** Calendar arithmetic on YYYY-MM-DD days. */
export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
