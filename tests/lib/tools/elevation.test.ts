import { afterEach, describe, expect, it, vi } from "vitest";
import { epqsFeet, getStreetElevation, threeDepFeet } from "@/lib/tools/elevation";
import { BriefingError } from "@/lib/errors";
import { Elevation } from "@/lib/types";
import seed from "@/data/elevation-seed.json";
import { fixture, host, stubFetch, type Reply } from "./fakeFetch";

const EPQS = "epqs.nationalmap.gov";
const THREE_DEP = "elevation.nationalmap.gov";
const epqs = (file: string, status = 200): Reply => ({ body: fixture(`elevation/${file}`), status });
const threeDep = epqs;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const ROWS = [
  // address, lat, lon (as in issue #2), Census lat/lon, street ft, fixture name
  ["123 Marine Ave", 33.604785, -117.889857, 33.604784752949, -117.889856780848, 6.62, "marine-ave"],
  ["600 E Balboa Blvd", 33.602573, -117.900896, 33.602573078351, -117.900895698219, 8.03, "e-balboa-blvd"],
  ["2900 Ocean Blvd", 33.595296, -117.87695, 33.595295884615, -117.876950364615, 67.56, "ocean-blvd"],
] as const;

describe("epqsFeet", () => {
  it.each(ROWS)("reads %s in feet", async (_a, lat, lon, _clat, _clon, ft, name) => {
    const { calls } = stubFetch(host(EPQS, epqs(`epqs-${name}.json`)));
    expect(await epqsFeet(lat, lon)).toBeCloseTo(ft, 2);
    expect(calls[0].searchParams.get("units")).toBe("Feet");
    expect(Number(calls[0].searchParams.get("x"))).toBe(lon);
    expect(Number(calls[0].searchParams.get("y"))).toBe(lat);
  });

  it.each([
    ["the no-data sentinel", "epqs-sentinel.synthetic.json"],
    ["a timeout message sent with status 200", "epqs-timeout.json"],
    ["a plain-text error", "epqs-invalid.txt"],
  ])("rejects %s", async (_label, file) => {
    stubFetch(host(EPQS, epqs(file)));
    await expect(epqsFeet(33.6, -117.9)).rejects.toThrow();
  });
});

describe("threeDepFeet", () => {
  it.each(ROWS)("converts %s from metres to feet", async (_a, lat, lon, _clat, _clon, ft, name) => {
    stubFetch(host(THREE_DEP, threeDep(`3dep-${name}.json`)));
    expect(await threeDepFeet(lat, lon)).toBeCloseTo(ft, 2);
  });

  it("converts 2.0191 m to 6.6243 ft", async () => {
    stubFetch(host(THREE_DEP, threeDep("3dep-marine-ave.json")));
    expect(await threeDepFeet(33.6, -117.9)).toBeCloseTo(2.0191 * 3.28084, 6);
  });

  it.each([
    ["a NoData pixel", "3dep-nodata.json"],
    ["an error body sent with status 200", "3dep-error-200.json"],
  ])("rejects %s", async (_label, file) => {
    stubFetch(host(THREE_DEP, threeDep(file)));
    await expect(threeDepFeet(33.6, -117.9)).rejects.toThrow();
  });
});

describe("elevation seed file", () => {
  it.each(ROWS)("holds %s", (_a, lat, lon, _clat, _clon, ft) => {
    const row = seed.points.find((p) => Math.abs(p.lat - lat) < 1e-5 && Math.abs(p.lon - lon) < 1e-5);
    expect(row?.streetFt).toBeCloseTo(ft, 2);
  });
});

describe("getStreetElevation", () => {
  it.each(ROWS)("answers %s from the seed file, using the Census coordinates", async (_a, _lat, _lon, clat, clon, ft) => {
    const { fn } = stubFetch();
    const elev = await getStreetElevation(clat, clon);
    expect(Elevation.parse(elev)).toEqual(elev);
    expect(elev).toMatchObject({ datum: "NAVD88", source: "seed" });
    expect(elev.streetFt).toBeCloseTo(ft, 2);
    expect(fn).not.toHaveBeenCalled();
  });

  it("uses EPQS when 3DEP fails", async () => {
    stubFetch(host(EPQS, epqs("epqs-e-balboa-blvd.json")), host(THREE_DEP, threeDep("3dep-502.html", 502)));
    const elev = await getStreetElevation(33.61001, -117.91001);
    expect(elev.source).toBe("epqs");
    expect(elev.streetFt).toBeCloseTo(8.03, 2);
  });

  it("uses 3DEP, converted to feet, when EPQS times out", async () => {
    stubFetch(host(EPQS, epqs("epqs-timeout.json")), host(THREE_DEP, threeDep("3dep-ocean-blvd.json")));
    const elev = await getStreetElevation(33.61002, -117.91002);
    expect(elev.source).toBe("3dep");
    expect(elev.streetFt).toBeCloseTo(67.56, 2);
  });

  it("throws DATA_UNAVAILABLE when both services fail", async () => {
    stubFetch(host(EPQS, epqs("epqs-timeout.json")), host(THREE_DEP, threeDep("3dep-504.html", 504)));
    const err = await getStreetElevation(33.61003, -117.91003).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BriefingError);
    expect((err as BriefingError).code).toBe("DATA_UNAVAILABLE");
  });

  it("gives up with DATA_UNAVAILABLE after 30 seconds", async () => {
    vi.useFakeTimers();
    stubFetch(host(EPQS, "hang"), host(THREE_DEP, "hang"));
    const result = getStreetElevation(33.61004, -117.91004).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(29_000);
    let settled = false;
    void result.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    const err = await result;
    expect((err as BriefingError).code).toBe("DATA_UNAVAILABLE");
  });

  it("caches by coordinates rounded to 5 decimals", async () => {
    const { fn } = stubFetch(host(EPQS, epqs("epqs-marine-ave.json")), host(THREE_DEP, "hang"));
    const first = await getStreetElevation(33.620001, -117.920001);
    const second = await getStreetElevation(33.620004, -117.920004);
    expect(second).toEqual(first);
    expect(fn).toHaveBeenCalledTimes(2); // one EPQS and one 3DEP request, both from the first call
  });

  it("cancels the slower service once one answers", async () => {
    const { fn } = stubFetch(host(EPQS, epqs("epqs-marine-ave.json")), host(THREE_DEP, "hang"));
    await getStreetElevation(33.63, -117.93);
    const threeDepCall = fn.mock.calls.find(([u]) => String(u).includes(THREE_DEP));
    expect((threeDepCall?.[1] as RequestInit | undefined)?.signal?.aborted).toBe(true);
  });
});
