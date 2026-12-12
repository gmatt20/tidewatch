import { beforeEach, describe, expect, test, vi } from "vitest";
import { Offset } from "@/lib/types";
import { clearOffsetCache, getHarborOffset } from "@/lib/tools/offset";
import { fixture, RECORDED_AT, setNow, stubTideFetch } from "./tide-fetch";

beforeEach(() => {
  clearOffsetCache();
  setNow(RECORDED_AT);
  return () => vi.useRealTimers();
});

describe("getHarborOffset from the BYBC1 gauge", () => {
  test("averages Dec 5-11 to 1.15 ft over 7 days", async () => {
    stubTideFetch();
    const offset = await getHarborOffset();
    expect(Offset.parse(offset)).toEqual(offset);
    expect(offset.basis).toBe("harbor-gauge");
    expect(offset.daysUsed).toBe(7);
    expect(offset.expectedFt).toBeCloseTo(1.148, 3);
    expect(Math.abs(offset.expectedFt - 1.15)).toBeLessThanOrEqual(0.02);
  });

  test("uses the city's 22-inch scenario for the worst case", async () => {
    stubTideFetch();
    expect((await getHarborOffset()).worstCaseFt).toBeCloseTo(22 / 12, 9);
  });

  test("describes the window in plain words, rounded only for display", async () => {
    stubTideFetch();
    const { note, sourceUrl } = await getHarborOffset();
    expect(note).toContain("1.15 ft");
    expect(note).toContain("Dec 5");
    expect(note).toContain("Dec 11");
    expect(sourceUrl).toContain("BYBC1");
  });

  test("asks for the last 7 complete Pacific days, in UTC", async () => {
    const calls = stubTideFetch();
    await getHarborOffset();
    const gauge = calls.gauge[0].searchParams;
    expect(gauge.get("stations")).toBe("BYBC1");
    expect(gauge.get("sts")).toBe("2026-12-05T08:00Z");
    expect(gauge.get("ets")).toBe("2026-12-12T08:00Z");
    const predictions = calls.pastWeekHilo[0].searchParams;
    expect(predictions.get("begin_date")).toBe("20261205");
    expect(predictions.get("end_date")).toBe("20261211");
  });

  test("ignores the reading at the end time, which falls on today", async () => {
    // Give the Dec 12 00:00 PST reading a huge value. It must not count.
    const csv = fixture("bybc1-dec05-11.csv").replace(
      "BYBC1,2026-12-12 08:00:00,4.35,4.52,",
      "BYBC1,2026-12-12 08:00:00,4.35,99,",
    );
    stubTideFetch({ gauge: csv });
    const offset = await getHarborOffset();
    expect(offset.daysUsed).toBe(7);
    expect(offset.expectedFt).toBeCloseTo(1.148, 3);
  });
});

describe("missing data", () => {
  test("skips blank and 'M' readings and drops a day under 200 readings", async () => {
    stubTideFetch({ gauge: fixture("bybc1-missing-readings.csv") });
    const offset = await getHarborOffset();
    expect(offset.basis).toBe("harbor-gauge");
    expect(offset.daysUsed).toBe(6);
    expect(offset.expectedFt).toBeCloseTo((1.19 + 1.173 + 1.04 + 1.0 + 1.154 + 1.254) / 6, 3);
  });

  test("counts a day with exactly 200 readings", async () => {
    // Dec 6 has 210 readings in the fixture. Drop 10 so it has exactly 200.
    const lines = fixture("bybc1-dec05-11.csv").split("\n");
    let dropped = 0;
    const csv = lines
      .filter((line) => {
        const dec6 = line >= "BYBC1,2026-12-06 08:00" && line < "BYBC1,2026-12-07 08:00";
        if (dec6 && dropped < 10 && !line.includes(",7.23,")) {
          dropped += 1;
          return false;
        }
        return true;
      })
      .join("\n");
    stubTideFetch({ gauge: csv });
    expect((await getHarborOffset()).daysUsed).toBe(7);
  });
});

describe("falls back to 1.15 ft", () => {
  const expectFallback = (offset: Offset) => {
    expect(Offset.parse(offset)).toEqual(offset);
    expect(offset.basis).toBe("fallback");
    expect(offset.expectedFt).toBe(1.15);
    expect(offset.worstCaseFt).toBeCloseTo(22 / 12, 9);
    expect(offset.daysUsed).toBe(0);
    expect(offset.note).toContain("Dec 12, 2026");
  };

  test("with fewer than 3 usable days", async () => {
    stubTideFetch({ gauge: fixture("bybc1-two-days.csv") });
    expectFallback(await getHarborOffset());
  });

  test("with an empty response", async () => {
    stubTideFetch({ gauge: fixture("bybc1-empty.csv") });
    expectFallback(await getHarborOffset());
  });

  test("with the gauge service's 'no results' text", async () => {
    stubTideFetch({ gauge: fixture("bybc1-no-results.txt") });
    expectFallback(await getHarborOffset());
  });

  test("when the gauge returns 5xx twice", async () => {
    const calls = stubTideFetch({ gauge: 503 });
    expectFallback(await getHarborOffset());
    expect(calls.gauge).toHaveLength(2);
  });

  test("when the gauge cannot be reached", async () => {
    stubTideFetch({ gauge: new TypeError("fetch failed") });
    expectFallback(await getHarborOffset());
  });

  test("when last week's predictions fail", async () => {
    stubTideFetch({ pastWeekHilo: fixture("noaa-error.json") });
    expectFallback(await getHarborOffset());
  });
});

describe("caching", () => {
  test("reuses a gauge result for 30 minutes", async () => {
    const calls = stubTideFetch();
    await getHarborOffset();
    setNow("2026-12-12T19:29:00Z");
    await getHarborOffset();
    expect(calls.gauge).toHaveLength(1);
    setNow("2026-12-12T19:31:00Z");
    await getHarborOffset();
    expect(calls.gauge).toHaveLength(2);
  });

  test("shares one request between overlapping calls", async () => {
    const calls = stubTideFetch();
    await Promise.all([getHarborOffset(), getHarborOffset()]);
    expect(calls.gauge).toHaveLength(1);
  });

  test("does not keep a fallback, so the gauge is tried again next time", async () => {
    stubTideFetch({ gauge: new TypeError("fetch failed") });
    expect((await getHarborOffset()).basis).toBe("fallback");
    stubTideFetch();
    expect((await getHarborOffset()).basis).toBe("harbor-gauge");
  });
});
