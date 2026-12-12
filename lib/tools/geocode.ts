import { z } from "zod";
import { BriefingError } from "@/lib/errors";
import { fetchJson } from "@/lib/http";
import type { Location, Neighborhood } from "@/lib/types";

const CENSUS_URL = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";
const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const TIMEOUT_MS = 8_000;

/**
 * Newport Beach ZIPs and the neighborhood each one stands for. The city name
 * is never checked: Census returns "CORONA DEL MAR" for 92625.
 */
const NEIGHBORHOODS: Record<string, Neighborhood> = {
  "92662": "Balboa Island",
  "92661": "Balboa Peninsula",
  "92663": "West Newport / Lido / Newport Island",
  "92625": "Corona del Mar",
  "92660": "Newport Center / Back Bay",
  "92657": "Newport Coast",
};

type Match = Omit<Location, "input" | "neighborhood">;

const CensusResponse = z.object({
  result: z.object({
    addressMatches: z.array(
      z.object({
        matchedAddress: z.string(),
        // Census puts longitude in x and latitude in y.
        coordinates: z.object({ x: z.number(), y: z.number() }),
        addressComponents: z.object({ zip: z.string().optional() }).optional(),
      }),
    ),
  }),
});

const NominatimResponse = z.array(
  z.object({
    lat: z.coerce.number(),
    lon: z.coerce.number(),
    display_name: z.string(),
    address: z.object({ postcode: z.string().optional() }).optional(),
  }),
);

async function census(address: string): Promise<Match | null> {
  const url = new URL(CENSUS_URL);
  url.searchParams.set("address", address);
  url.searchParams.set("benchmark", "Public_AR_Current");
  url.searchParams.set("format", "json");
  const data = CensusResponse.parse(await fetchJson(url.href, { timeoutMs: TIMEOUT_MS }));
  const m = data.result.addressMatches[0];
  if (!m) return null;
  return {
    matchedAddress: m.matchedAddress,
    lat: m.coordinates.y,
    lon: m.coordinates.x,
    zip: (m.addressComponents?.zip ?? "").slice(0, 5),
    source: "census",
  };
}

async function nominatim(address: string): Promise<Match | null> {
  const url = new URL(NOMINATIM_URL);
  url.searchParams.set("q", address);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("countrycodes", "us");
  const data = NominatimResponse.parse(await fetchJson(url.href, { timeoutMs: TIMEOUT_MS }));
  const p = data[0];
  if (!p) return null;
  return {
    matchedAddress: p.display_name,
    lat: p.lat,
    lon: p.lon,
    zip: (p.address?.postcode ?? "").slice(0, 5),
    source: "nominatim",
  };
}

function isUsable(m: Match | null): m is Match {
  return m !== null && Number.isFinite(m.lat) && Number.isFinite(m.lon);
}

/** Turns an address into a location inside Newport Beach. Throws BriefingError. */
export async function geocode(address: string): Promise<Location> {
  const input = address.trim();
  if (!input) throw new BriefingError("BAD_REQUEST", "Enter a street address.");

  let serviceFailed = false;
  let match: Match | null = null;
  for (const lookup of [census, nominatim]) {
    try {
      match = await lookup(input);
    } catch {
      serviceFailed = true;
      continue;
    }
    if (isUsable(match)) break;
  }

  if (!isUsable(match)) {
    // If a geocoder was down, we can't say the address doesn't exist.
    if (serviceFailed) {
      throw new BriefingError("DATA_UNAVAILABLE", "The address lookup service is unavailable. Try again shortly.");
    }
    throw new BriefingError("ADDRESS_NOT_FOUND", "We couldn't find that address. Check the street and number.");
  }

  const neighborhood = NEIGHBORHOODS[match.zip];
  if (!neighborhood) {
    throw new BriefingError("OUT_OF_AREA", "TideWatch only covers Newport Beach, CA.");
  }

  return { ...match, input, neighborhood };
}
