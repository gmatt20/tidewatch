import { afterEach, describe, expect, it, vi } from "vitest";
import { geocode } from "@/lib/tools/geocode";
import { BriefingError } from "@/lib/errors";
import { Location } from "@/lib/types";
import { fixture, host, stubFetch } from "./fakeFetch";

const CENSUS = "geocoding.geo.census.gov";
const NOMINATIM = "nominatim.openstreetmap.org";
const census = (name: string) => host(CENSUS, { body: fixture(`geocode/census-${name}.json`) });
const nominatim = (name: string) => host(NOMINATIM, { body: fixture(`geocode/nominatim-${name}.json`) });

afterEach(() => vi.unstubAllGlobals());

async function codeOf(p: Promise<unknown>): Promise<string> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(BriefingError);
  return (err as BriefingError).code;
}

describe("geocode", () => {
  it.each([
    ["123 Marine Ave, Newport Beach, CA", "marine-ave", 33.604785, -117.889857, "92662", "Balboa Island"],
    ["600 E Balboa Blvd, Newport Beach, CA", "e-balboa-blvd", 33.602573, -117.900896, "92661", "Balboa Peninsula"],
    ["2900 Ocean Blvd, Corona del Mar, CA", "ocean-blvd", 33.595296, -117.87695, "92625", "Corona del Mar"],
  ])("finds %s with Census, reading x as longitude", async (address, name, lat, lon, zip, neighborhood) => {
    stubFetch(census(name));
    const loc = await geocode(address);
    expect(Location.parse(loc)).toEqual(loc);
    expect(loc.source).toBe("census");
    expect(loc.input).toBe(address);
    expect(loc.lat).toBeCloseTo(lat, 5);
    expect(loc.lon).toBeCloseTo(lon, 5);
    expect(loc.zip).toBe(zip);
    expect(loc.neighborhood).toBe(neighborhood);
  });

  it("sends the address to Census as a one-line query", async () => {
    const { calls } = stubFetch(census("marine-ave"));
    await geocode("123 Marine Ave, Newport Beach, CA");
    expect(calls[0].pathname).toBe("/geocoder/locations/onelineaddress");
    expect(calls[0].searchParams.get("address")).toBe("123 Marine Ave, Newport Beach, CA");
    expect(calls[0].searchParams.get("benchmark")).toBe("Public_AR_Current");
  });

  it("falls back to Nominatim when Census has no match", async () => {
    const { calls } = stubFetch(census("civic-center"), nominatim("civic-center"));
    const loc = await geocode("100 Civic Center Dr, Newport Beach, CA");
    expect(loc.source).toBe("nominatim");
    expect(loc.lat).toBeCloseTo(33.6087402, 6);
    expect(loc.lon).toBeCloseTo(-117.8727028, 6);
    expect(loc.zip).toBe("92660");
    expect(loc.neighborhood).toBe("Newport Center / Back Bay");
    expect(calls.map((u) => u.host)).toEqual([CENSUS, NOMINATIM]);
  });

  it("falls back to Nominatim when Census is down", async () => {
    stubFetch(host(CENSUS, { body: "Service Unavailable", status: 503 }), nominatim("civic-center"));
    const loc = await geocode("100 Civic Center Dr, Newport Beach, CA");
    expect(loc.source).toBe("nominatim");
  });

  it("rejects an address outside Newport Beach as OUT_OF_AREA", async () => {
    stubFetch(census("new-york"));
    expect(await codeOf(geocode("350 5th Ave, New York, NY"))).toBe("OUT_OF_AREA");
  });

  it("reports ADDRESS_NOT_FOUND when neither geocoder matches", async () => {
    stubFetch(census("not-found"), nominatim("not-found"));
    expect(await codeOf(geocode("zzzz not a real place 99999"))).toBe("ADDRESS_NOT_FOUND");
  });

  it('reports DATA_UNAVAILABLE, not "not found", when a geocoder failed', async () => {
    stubFetch(host(CENSUS, "network-error"), nominatim("not-found"));
    expect(await codeOf(geocode("100 Civic Center Dr, Newport Beach, CA"))).toBe("DATA_UNAVAILABLE");
  });

  it("rejects a blank address as BAD_REQUEST without calling any service", async () => {
    const { fn } = stubFetch();
    expect(await codeOf(geocode("   "))).toBe("BAD_REQUEST");
    expect(fn).not.toHaveBeenCalled();
  });

  it("keeps the address out of error messages", async () => {
    stubFetch(census("new-york"));
    const err = await geocode("350 5th Ave, New York, NY").catch((e: Error) => e);
    expect((err as Error).message).not.toMatch(/5th Ave/i);
  });
});
