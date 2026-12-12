/**
 * The tide window a briefing covers. Defaults to the Christmas-week king
 * tides; callers may pick any window of up to MAX_DAYS days.
 */
import { z } from "zod";
import { BriefingError } from "./errors";

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const DAY_MS = 86_400_000;
export const MAX_DAYS = 14;

export const DateRange = z.object({ start: Day, end: Day });
export type DateRange = z.infer<typeof DateRange>;

export const DEFAULT_RANGE: DateRange = { start: "2026-12-22", end: "2026-12-26" };

const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Number of days in the window, both ends included. */
export const rangeDays = ({ start, end }: DateRange) => Math.round((dayMs(end) - dayMs(start)) / DAY_MS) + 1;

export const isDefaultRange = (r: DateRange) => r.start === DEFAULT_RANGE.start && r.end === DEFAULT_RANGE.end;

/** "20261222", as NOAA wants it. */
export const noaaDay = (day: string) => day.replaceAll("-", "");

/** The day after `end`, as YYYY-MM-DD. */
export const dayAfter = (day: string) => new Date(dayMs(day) + DAY_MS).toISOString().slice(0, 10);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Dec 22-26, 2026", "Dec 30, 2026-Jan 2, 2027". Plain hyphens, for prompts. */
export function rangeLabel({ start, end }: DateRange): string {
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  if (start === end) return `${MONTHS[sm - 1]} ${sd}, ${sy}`;
  if (sy !== ey) return `${MONTHS[sm - 1]} ${sd}, ${sy}-${MONTHS[em - 1]} ${ed}, ${ey}`;
  if (sm !== em) return `${MONTHS[sm - 1]} ${sd}-${MONTHS[em - 1]} ${ed}, ${sy}`;
  return `${MONTHS[sm - 1]} ${sd}-${ed}, ${sy}`;
}

/**
 * A window from untrusted input. Missing parts fall back to the default.
 * Throws BAD_REQUEST for bad dates, an end before the start, or too many days.
 */
export function parseRange(start: unknown, end: unknown): DateRange {
  if (start == null && end == null) return DEFAULT_RANGE;
  const parsed = DateRange.safeParse({ start, end });
  const bad = () =>
    new BriefingError("BAD_REQUEST", `Pick a start and end date (YYYY-MM-DD), at most ${MAX_DAYS} days apart.`);
  if (!parsed.success) throw bad();
  const range = parsed.data;
  if (Number.isNaN(dayMs(range.start)) || Number.isNaN(dayMs(range.end))) throw bad();
  const days = rangeDays(range);
  if (days < 1 || days > MAX_DAYS) throw bad();
  return range;
}
