import { describe, expect, it } from "vitest";
import { ft, marginPhrase, pacificClock, pacificDayShort, pacificTime } from "@/components/format";

describe("ft", () => {
  it("rounds to one decimal", () => {
    expect(ft(8.139)).toBe("8.1 ft");
    expect(ft(-1.96)).toBe("-2.0 ft");
  });
});

describe("marginPhrase", () => {
  it("says above when water is higher than the street", () => {
    expect(marginPhrase(1.515)).toBe("about 1.5 ft above your street");
  });

  it("says below when water is lower than the street", () => {
    expect(marginPhrase(-0.42)).toBe("about 0.4 ft below your street");
  });

  it("says level when the margin rounds to zero", () => {
    expect(marginPhrase(0.04)).toBe("about level with your street");
    expect(marginPhrase(-0.04)).toBe("about level with your street");
  });
});

describe("Pacific time", () => {
  const peak = "2026-12-24T08:26:00-08:00";

  it("formats a date and time", () => {
    expect(pacificTime(peak)).toBe("Thu, Dec 24, 8:26 AM");
  });

  it("formats a clock time", () => {
    expect(pacificClock(peak)).toBe("8:26 AM");
  });

  it("formats a UTC time in Pacific", () => {
    expect(pacificTime("2026-12-22T01:00:00Z")).toBe("Mon, Dec 21, 5:00 PM");
  });

  it("formats a short day label", () => {
    expect(pacificDayShort(Date.parse("2026-12-24T12:00:00-08:00"))).toBe("Thu 24");
  });
});
