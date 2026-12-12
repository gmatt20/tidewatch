import { z } from "zod";
import seed from "@/data/elevation-seed.json";
import { BriefingError } from "@/lib/errors";
import { fetchJson, fetchText } from "@/lib/http";
import type { Elevation } from "@/lib/types";

const EPQS_URL = "https://epqs.nationalmap.gov/v1/json";
const THREE_DEP_URL = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/identify";
const TIMEOUT_MS = 30_000;
const FEET_PER_METRE = 3.28084;
/** How close (in degrees, about 1 m) a point must be to a seed row to use it. */
const SEED_TOLERANCE_DEG = 1e-5;
/**
 * Any street in Newport Beach lies inside this range. EPQS marks missing data
 * with -1000000, and anything else outside it is a bad reading.
 */
const MIN_FT = -50;
const MAX_FT = 2_000;

/** EPQS answers `{ value: <feet> }`, or 200 with a message when it times out. */
const EpqsResponse = z.object({ value: z.number() });
/** 3DEP answers `{ value: "<metres>" }`, or "NoData", or 200 with `{ error }`. */
const ThreeDepResponse = z.object({ value: z.string().regex(/^-?\d+(\.\d+)?$/) });

const cache = new Map<string, Elevation>();

function checkFeet(ft: number, service: string): number {
  if (!Number.isFinite(ft) || ft < MIN_FT || ft > MAX_FT) {
    throw new Error(`${service} returned no usable elevation`);
  }
  return ft;
}

/** Ground elevation in feet NAVD88 from USGS EPQS, which answers in feet when asked. */
export async function epqsFeet(lat: number, lon: number, signal?: AbortSignal): Promise<number> {
  const url = new URL(EPQS_URL);
  url.searchParams.set("x", String(lon));
  url.searchParams.set("y", String(lat));
  url.searchParams.set("units", "Feet");
  url.searchParams.set("wkid", "4326");
  // EPQS sometimes answers 200 with plain text, so parse it ourselves.
  const text = await fetchText(url.href, { timeoutMs: TIMEOUT_MS, signal });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error("EPQS returned a body that is not JSON");
  }
  return checkFeet(EpqsResponse.parse(body).value, "EPQS");
}

/** Ground elevation in feet NAVD88 from the USGS 3DEP image service, which answers in metres. */
export async function threeDepFeet(lat: number, lon: number, signal?: AbortSignal): Promise<number> {
  const url = new URL(THREE_DEP_URL);
  url.searchParams.set("geometry", JSON.stringify({ x: lon, y: lat, spatialReference: { wkid: 4326 } }));
  url.searchParams.set("geometryType", "esriGeometryPoint");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("returnCatalogItems", "false");
  url.searchParams.set("f", "json");
  const { value } = ThreeDepResponse.parse(await fetchJson(url.href, { timeoutMs: TIMEOUT_MS, signal }));
  return checkFeet(Number(value) * FEET_PER_METRE, "3DEP");
}

function fromSeed(lat: number, lon: number): Elevation | null {
  const row = seed.points.find(
    (p) => Math.abs(p.lat - lat) <= SEED_TOLERANCE_DEG && Math.abs(p.lon - lon) <= SEED_TOLERANCE_DEG,
  );
  return row ? { streetFt: row.streetFt, datum: "NAVD88", source: "seed" } : null;
}

/**
 * Street elevation from USGS. Checks the seed file and cache, then asks EPQS
 * and 3DEP at once and takes whichever answers first. Throws BriefingError if
 * no source answers.
 */
export async function getStreetElevation(lat: number, lon: number): Promise<Elevation> {
  const seeded = fromSeed(lat, lon);
  if (seeded) return seeded;

  const key = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("elevation lookup timed out")), TIMEOUT_MS);
  try {
    const elevation = await Promise.any([
      epqsFeet(lat, lon, controller.signal).then(
        (streetFt): Elevation => ({ streetFt, datum: "NAVD88", source: "epqs" }),
      ),
      threeDepFeet(lat, lon, controller.signal).then(
        (streetFt): Elevation => ({ streetFt, datum: "NAVD88", source: "3dep" }),
      ),
    ]);
    cache.set(key, elevation);
    return elevation;
  } catch {
    throw new BriefingError("DATA_UNAVAILABLE", "The street elevation service is unavailable. Try again shortly.");
  } finally {
    clearTimeout(timer);
    controller.abort(); // stop the slower request
  }
}
