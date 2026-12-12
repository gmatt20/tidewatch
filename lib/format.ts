/**
 * Text for residents and the checks on it: heights, Pacific times and phone
 * numbers. Every date this app handles is in December, so Pacific time here is
 * always standard time (-08:00).
 */

const PACIFIC = "America/Los_Angeles";
const HOUR_MS = 60 * 60 * 1000;

/** Formats a height or gap for residents, such as "8.1 ft". Halves round up. */
export const formatFt = (ft: number) => `${(Math.round(ft * 10) / 10).toFixed(1)} ft`;

/** True when a height or gap would show as "0.0 ft" either side of zero. */
export const roundsToZero = (ft: number) => formatFt(Math.abs(ft)) === formatFt(0);

/** Such as "about 1.5 ft above your street". */
export function againstStreet(waterFt: number, streetFt: number): string {
  const gap = waterFt - streetFt;
  if (roundsToZero(gap)) return "about level with your street";
  return `about ${formatFt(Math.abs(gap))} ${gap > 0 ? "above" : "below"} your street`;
}

/** Newer ICU puts a narrow no-break space before AM/PM. */
const pacific = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: PACIFIC, ...options })
    .format(new Date(iso))
    .replace(/ /g, " ");

/** Such as "Thursday, Dec 24". */
export const formatDay = (iso: string) => pacific(iso, { weekday: "long", month: "short", day: "numeric" });

/** Such as "8:26 AM". */
export const formatClock = (iso: string) => pacific(iso, { hour: "numeric", minute: "2-digit" });

/** Such as "Thu, Dec 24, 8:26 AM". */
export const formatWhen = (iso: string) =>
  pacific(iso, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** ISO time in Pacific Standard Time, such as "2026-12-24T08:26:00-08:00". */
export const toPacificIso = (ms: number) =>
  new Date(ms - 8 * HOUR_MS).toISOString().replace(/\.\d{3}Z$/, "-08:00");

/** A US phone number, such as "949-644-3055" or "(949) 644-3055". */
export const PHONE = /\(?\b\d{3}\)?[-.\s]\s?\d{3}[-.\s]\d{4}\b/g;

/** The digits of a phone number, so differently written numbers compare equal. */
export const phoneDigits = (text: string) => text.replace(/\D/g, "");
