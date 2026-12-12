/** Display helpers. Round only here; compare unrounded values elsewhere. */

const PACIFIC = "America/Los_Angeles";

/** Newer ICU puts a narrow no-break space before AM/PM. */
const tidy = (s: string) => s.replace(/[  ]/g, " ");

export const ft = (x: number) => `${x.toFixed(1)} ft`;

/** "about 1.5 ft above your street". Positive margin means water above the street. */
export const marginPhrase = (marginFt: number) => {
  const abs = Math.abs(marginFt);
  if (abs < 0.05) return "about level with your street";
  return `about ${abs.toFixed(1)} ft ${marginFt > 0 ? "above" : "below"} your street`;
};

/** "Thu, Dec 24, 8:26 AM" in Pacific time. */
export const pacificTime = (iso: string) =>
  tidy(
    new Intl.DateTimeFormat("en-US", {
      timeZone: PACIFIC,
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso)),
  );

/** "8:26 AM" in Pacific time. */
export const pacificClock = (iso: string) =>
  tidy(
    new Intl.DateTimeFormat("en-US", {
      timeZone: PACIFIC,
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso)),
  );

/** "Thu 24" in Pacific time, for chart ticks. */
export const pacificDayShort = (ms: number) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: PACIFIC,
    weekday: "short",
    day: "numeric",
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("weekday")} ${get("day")}`;
};
