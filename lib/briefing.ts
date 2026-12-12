import { composeBrief } from "./agent/compose";
import { fallbackBrief } from "./agent/fallback";
import { researchLocal } from "./agent/research";
import { BriefingError } from "./errors";
import { toPacificIso } from "./format";
import { DEFAULT_RANGE, type DateRange } from "./range";
import { assessRisk } from "./risk";
import { getAlerts } from "./tools/alerts";
import { getStreetElevation } from "./tools/elevation";
import { geocode } from "./tools/geocode";
import { getSeawall } from "./tools/seawall";
import { getTides } from "./tools/tides";
import { Briefing, type Brief, type Facts, type Research } from "./types";

const MIN_ADDRESS = 5;
const MAX_ADDRESS = 200;
const NO_RESEARCH: Research = { findings: [], sources: [], resources: [] };

type Gap = Briefing["degraded"][number];
/** The order gaps are listed in, so the same failures always read the same. */
const GAP_ORDER: Gap[] = ["research", "brief", "alerts", "offset"];

/**
 * What a failure is called in the logs. Only the error's class and code: a
 * message could hold the address.
 */
const describeError = (error: unknown) =>
  error instanceof BriefingError ? `${error.name} ${error.code}` : error instanceof Error ? error.name : "unknown error";

/** Runs one step and logs how long it took. Logs no arguments and no results. */
async function timed<T>(step: string, run: () => Promise<T>): Promise<T> {
  const start = performance.now();
  const ms = () => Math.round(performance.now() - start);
  try {
    const value = await run();
    console.info(`[briefing] ${step} ok in ${ms()} ms`);
    return value;
  } catch (error) {
    console.warn(`[briefing] ${step} failed after ${ms()} ms (${describeError(error)})`);
    throw error;
  }
}

/** A step the briefing can't do without: any failure becomes a BriefingError. */
async function required<T>(step: string, run: () => Promise<T>): Promise<T> {
  try {
    return await timed(step, run);
  } catch (error) {
    if (error instanceof BriefingError) throw error;
    throw new BriefingError("DATA_UNAVAILABLE", "Some of the data we need is unavailable right now. Try again shortly.");
  }
}

/** A step the briefing can go without: on failure, record the gap and use `fallback`. */
async function optional<T>(step: string, gap: Gap, gaps: Set<Gap>, run: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await timed(step, run);
  } catch {
    gaps.add(gap);
    return fallback;
  }
}

/** The trimmed address. Throws BAD_REQUEST unless it is 5 to 200 characters long. */
export function checkAddress(address: string): string {
  const input = address.trim();
  if (input.length < MIN_ADDRESS || input.length > MAX_ADDRESS) {
    throw new BriefingError(
      "BAD_REQUEST",
      `Enter a street address between ${MIN_ADDRESS} and ${MAX_ADDRESS} characters long.`,
    );
  }
  return input;
}

/** Runs every step for one address and tide window. Throws BriefingError. */
export const buildBriefing: (address: string, range?: DateRange) => Promise<Briefing> = async (
  address,
  range = DEFAULT_RANGE,
) => {
  const start = performance.now();
  const input = checkAddress(address);
  const gaps = new Set<Gap>();

  const location = await required("geocode", () => geocode(input));

  // Research needs only the neighborhood, so it runs while the slow elevation lookup does.
  const [elevation, tides, alerts, research] = await Promise.all([
    required("elevation", () => getStreetElevation(location.lat, location.lon)),
    required("tides", () => getTides(range)),
    optional("alerts", "alerts", gaps, () => getAlerts(location.lat, location.lon), []),
    optional("research", "research", gaps, () => researchLocal(location.neighborhood, new Date(), { range }), NO_RESEARCH),
  ]);
  if (tides.offset.basis === "fallback") gaps.add("offset");

  const seawall = getSeawall(location.neighborhood);
  const risk = assessRisk(elevation, tides, seawall);
  const facts: Facts = { location, elevation, seawall, tides, risk, alerts };

  const written = await optional<Brief | null>("brief", "brief", gaps, () => composeBrief(facts, research, { range }), null);
  const brief = written ?? fallbackBrief(facts);

  const briefing = Briefing.parse({
    ...facts,
    ...brief,
    generatedAt: toPacificIso(Date.now()),
    cached: false,
    degraded: GAP_ORDER.filter((gap) => gaps.has(gap)),
  });
  console.info(`[briefing] total ok in ${Math.round(performance.now() - start)} ms`);
  return briefing;
};
