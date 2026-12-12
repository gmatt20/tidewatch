/**
 * The contract between the API and the UI. Tell the other teammate before
 * changing it.
 *
 * - Heights are feet NAVD88. Offsets and margins are feet.
 * - Times are ISO 8601 with a UTC offset. Tide times use Pacific time (-08:00).
 * - Each schema shares its name with its type: `Briefing.parse(x)` and
 *   `const b: Briefing`.
 * - These validate our own data. Give Claude simpler schemas of its own and
 *   map the result into these.
 */
import { z } from "zod";

const Feet = z.number();
const Time = z.iso.datetime({ offset: true });
/** Web links only, so a bad source can't become a `javascript:` link. */
const WebUrl = z.url({ protocol: /^https?$/ });

export const Neighborhood = z.enum([
  "Balboa Island", // 92662
  "Balboa Peninsula", // 92661
  "West Newport / Lido / Newport Island", // 92663
  "Corona del Mar", // 92625
  "Newport Center / Back Bay", // 92660
  "Newport Coast", // 92657
]);
export type Neighborhood = z.infer<typeof Neighborhood>;

export const Location = z.object({
  input: z.string(),
  matchedAddress: z.string(),
  lat: z.number(),
  lon: z.number(),
  zip: z.string().regex(/^\d{5}$/),
  neighborhood: Neighborhood,
  source: z.enum(["census", "nominatim"]),
});
export type Location = z.infer<typeof Location>;

export const Elevation = z.object({
  streetFt: Feet,
  datum: z.literal("NAVD88"),
  source: z.enum(["epqs", "3dep", "seed"]),
});
export type Elevation = z.infer<typeof Elevation>;

export const Seawall = z.object({
  /** null when no height with a confirmed datum is known. */
  heightFt: Feet.nullable(),
  approximate: z.literal(true),
  note: z.string(),
  sourceUrl: WebUrl.nullable(),
});
export type Seawall = z.infer<typeof Seawall>;

/** How far the harbor is running above the predicted tide. */
export const Offset = z.object({
  /** Recent average, used for the risk level. */
  expectedFt: Feet,
  /** The city's 22-inch scenario. */
  worstCaseFt: Feet,
  basis: z.enum(["harbor-gauge", "fallback"]),
  daysUsed: z.number().int().nonnegative(),
  note: z.string(),
  sourceUrl: WebUrl,
});
export type Offset = z.infer<typeof Offset>;

export const Peak = z.object({
  t: Time,
  predictedFt: Feet,
  /** predictedFt + offset.expectedFt */
  expectedFt: Feet,
  /** predictedFt + offset.worstCaseFt */
  worstCaseFt: Feet,
});
export type Peak = z.infer<typeof Peak>;

export const Tides = z.object({
  stationId: z.string(),
  datum: z.literal("NAVD88"),
  /** Add this to a height in MLLW to get NAVD88. */
  mllwToNavd88Ft: Feet,
  offset: Offset,
  /** Predictions only. Add an offset to draw the expected or worst-case line. */
  series: z.array(z.object({ t: Time, predictedFt: Feet })).min(1),
  /** The highest tide of each day, in date order. */
  peaks: z.array(Peak).min(1),
});
export type Tides = z.infer<typeof Tides>;

export const RiskLevel = z.enum(["high", "watch", "low"]);
export type RiskLevel = z.infer<typeof RiskLevel>;

export const Risk = z.object({
  level: RiskLevel,
  /** The day with the highest expected water. */
  peak: Peak,
  /** Expected peak minus street elevation. Positive means above the street. */
  marginFt: Feet,
  /** null when the wall height is unknown. */
  wallOvertopped: z.boolean().nullable(),
  reasons: z.array(z.string()),
});
export type Risk = z.infer<typeof Risk>;

export const Alert = z.object({
  event: z.string(),
  headline: z.string(),
  severity: z.string(),
  onset: Time.nullable(),
  ends: Time.nullable(),
  url: WebUrl,
});
export type Alert = z.infer<typeof Alert>;

export const Source = z.object({ title: z.string(), url: WebUrl });
export type Source = z.infer<typeof Source>;

export const Action = z.object({
  id: z.string(),
  title: z.string(),
  detail: z.string(),
  deadline: Time.nullable(),
  sources: z.array(Source),
});
export type Action = z.infer<typeof Action>;

export const Resource = z.object({
  name: z.string(),
  detail: z.string(),
  url: WebUrl,
  phone: z.string().nullable(),
});
export type Resource = z.infer<typeof Resource>;

/** What the research agent found. Used by the API only, never sent to the UI. */
export const Research = z.object({
  findings: z.array(z.object({ claim: z.string(), sourceUrl: WebUrl })),
  sources: z.array(Source),
  resources: z.array(Resource),
});
export type Research = z.infer<typeof Research>;

/** Everything our own code computed or looked up. */
export const Facts = z.object({
  location: Location,
  elevation: Elevation,
  seawall: Seawall,
  tides: Tides,
  risk: Risk,
  alerts: z.array(Alert),
});
export type Facts = z.infer<typeof Facts>;

/** The written part: from Claude, or from the fallback template. */
export const Brief = z.object({
  summary: z.string(),
  actions: z.array(Action),
  resources: z.array(Resource),
});
export type Brief = z.infer<typeof Brief>;

/** What `POST /api/briefing` returns. */
export const Briefing = Facts.extend({
  ...Brief.shape,
  generatedAt: Time,
  cached: z.boolean(),
  /** Parts that failed, so the UI can say what is missing. Empty when all is well. */
  degraded: z.array(z.enum(["research", "brief", "alerts", "offset"])),
});
export type Briefing = z.infer<typeof Briefing>;
