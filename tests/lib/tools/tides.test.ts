import { beforeEach, describe, expect, test, vi } from "vitest";
import { BriefingError } from "@/lib/errors";
import { Tides } from "@/lib/types";
import { clearOffsetCache } from "@/lib/tools/offset";
import { clearTidesCache, getTides } from "@/lib/tools/tides";
import { fixture, RECORDED_AT, setNow, stubTideFetch } from "./tide-fetch";

const within = (actual: number, target: number, tolerance = 0.02) =>
  expect(Math.abs(actual - target)).toBeLessThanOrEqual(tolerance);

const failure = (promise: Promise<unknown>): Promise<Error> =>
  promise.then(
    () => {
      throw new Error("expected a failure");
    },
    (error: Error) => error,
  );

beforeEach(() => {
  clearTidesCache();
  clearOffsetCache();
  setNow(RECORDED_AT);
  return () => vi.useRealTimers();
});

describe("getTides", () => {
  test("returns a valid Tides in feet NAVD88 for station 9410580", async () => {
    stubTideFetch();
    const tides = await getTides();
    expect(Tides.parse(tides)).toEqual(tides);
    expect(tides.stationId).toBe("9410580");
    expect(tides.datum).toBe("NAVD88");
    expect(tides.mllwToNavd88Ft).toBeCloseTo(-0.18, 9);
    expect(tides.offset.basis).toBe("harbor-gauge");
  });

  test("the Dec 24 08:26 peak is 6.989 predicted, 8.14 expected, 8.82 worst case", async () => {
    stubTideFetch();
    const { peaks } = await getTides();
    const dec24 = peaks.find((p) => p.t.startsWith("2026-12-24"))!;
    expect(dec24.t).toBe("2026-12-24T08:26:00-08:00");
    expect(dec24.predictedFt).toBeCloseTo(6.989, 9);
    within(dec24.expectedFt, 8.14);
    within(dec24.worstCaseFt, 8.82);
  });

  test("has one peak per day, Dec 22-26, in date order, and Dec 24 is highest", async () => {
    stubTideFetch();
    const { peaks } = await getTides();
    expect(peaks.map((p) => p.t.slice(0, 16))).toEqual([
      "2026-12-22T06:52",
      "2026-12-23T07:38",
      "2026-12-24T08:26",
      "2026-12-25T09:15",
      "2026-12-26T10:05",
    ]);
    const highest = peaks.reduce((a, b) => (b.expectedFt > a.expectedFt ? b : a));
    expect(highest.t).toBe("2026-12-24T08:26:00-08:00");
  });

  test("each peak adds the offset to its predicted height", async () => {
    stubTideFetch();
    const { peaks, offset } = await getTides();
    for (const p of peaks) {
      expect(p.expectedFt).toBeCloseTo(p.predictedFt + offset.expectedFt, 9);
      expect(p.worstCaseFt).toBeCloseTo(p.predictedFt + offset.worstCaseFt, 9);
    }
  });

  test("the series is every 6 minutes, converted to NAVD88", async () => {
    stubTideFetch();
    const { series } = await getTides();
    expect(series).toHaveLength(5 * 240);
    expect(series[0]).toEqual({ t: "2026-12-22T00:00:00-08:00", predictedFt: expect.any(Number) });
    expect(series[0].predictedFt).toBeCloseTo(2.181 - 0.18, 9);
    expect(series.at(-1)!.t).toBe("2026-12-26T23:54:00-08:00");
  });

  test("converts with the looked-up datum, not a hardcoded one", async () => {
    const datums = JSON.parse(fixture("datums.json"));
    datums.datums.find((d: { name: string }) => d.name === "NAVD88").value = 3.61;
    stubTideFetch({ datums: JSON.stringify(datums) });
    const { peaks, mllwToNavd88Ft } = await getTides();
    expect(mllwToNavd88Ft).toBeCloseTo(-0.28, 9);
    expect(peaks[2].predictedFt).toBeCloseTo(7.169 - 0.28, 9);
  });
});

describe("failures", () => {
  test("a gauge failure still returns tides, with the fallback offset", async () => {
    stubTideFetch({ gauge: new TypeError("fetch failed") });
    const tides = await getTides();
    expect(tides.offset.basis).toBe("fallback");
    expect(tides.peaks[2].expectedFt).toBeCloseTo(6.989 + 1.15, 9);
  });

  test.each([
    ["6-minute predictions", { kingTide6min: 503 }],
    ["hi/lo predictions", { kingTideHilo: fixture("noaa-error.json") }],
    ["datums", { datums: new TypeError("fetch failed") }],
  ])("missing %s is a DATA_UNAVAILABLE error", async (_name, overrides) => {
    stubTideFetch(overrides);
    const error = await failure(getTides());
    expect(error).toBeInstanceOf(BriefingError);
    expect((error as BriefingError).code).toBe("DATA_UNAVAILABLE");
  });

  test("a failed fetch is not cached", async () => {
    stubTideFetch({ kingTideHilo: 503 });
    await failure(getTides());
    stubTideFetch();
    expect((await getTides()).peaks).toHaveLength(5);
  });
});

describe("caching", () => {
  test("keeps predictions for 6 hours but refreshes the offset every 30 minutes", async () => {
    const calls = stubTideFetch();
    await getTides();
    setNow("2026-12-12T19:45:00Z");
    await getTides();
    expect(calls.kingTide6min).toHaveLength(1);
    expect(calls.datums).toHaveLength(1);
    expect(calls.gauge).toHaveLength(2);
    setNow("2026-12-13T01:01:00Z");
    await getTides();
    expect(calls.kingTide6min).toHaveLength(2);
  });
});
