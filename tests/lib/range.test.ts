import { describe, expect, test } from "vitest";
import { DEFAULT_RANGE, isDefaultRange, parseRange, rangeDays, rangeLabel } from "@/lib/range";

describe("parseRange", () => {
  test("defaults to the Christmas-week king tides", () => {
    expect(parseRange(undefined, undefined)).toEqual(DEFAULT_RANGE);
    expect(isDefaultRange(parseRange(null, null))).toBe(true);
  });

  test("accepts a window of up to 14 days", () => {
    expect(parseRange("2027-01-01", "2027-01-14")).toEqual({ start: "2027-01-01", end: "2027-01-14" });
  });

  test.each([
    ["2027-01-05", "2027-01-01"],
    ["2027-01-01", "2027-01-20"],
    ["2027-1-1", "2027-01-02"],
    ["2027-01-01", undefined],
  ])("rejects %s to %s", (start, end) => {
    expect(() => parseRange(start, end)).toThrow(/at most 14 days/);
  });
});

describe("rangeLabel", () => {
  test("formats one month, two months and two years", () => {
    expect(rangeLabel(DEFAULT_RANGE)).toBe("Dec 22-26, 2026");
    expect(rangeLabel({ start: "2027-01-30", end: "2027-02-02" })).toBe("Jan 30-Feb 2, 2027");
    expect(rangeLabel({ start: "2026-12-30", end: "2027-01-02" })).toBe("Dec 30, 2026-Jan 2, 2027");
  });

  test("counts days inclusively", () => {
    expect(rangeDays(DEFAULT_RANGE)).toBe(5);
  });
});
