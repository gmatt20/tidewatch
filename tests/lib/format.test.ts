import { describe, expect, test } from "vitest";
import { assessRisk } from "@/lib/risk";
import {
  againstStreet,
  formatClock,
  formatDay,
  formatFt,
  formatWhen,
  PHONE,
  phoneDigits,
  roundsToZero,
  toPacificIso,
} from "@/lib/format";
import { mockBriefing } from "@/lib/mock";

const PEAK = "2026-12-24T08:26:00-08:00";

test("formatFt rounds halves up", () => {
  expect(formatFt(1.15)).toBe("1.2 ft");
  expect(formatFt(8.139)).toBe("8.1 ft");
});

test("roundsToZero matches what formatFt shows, on both sides of zero", () => {
  expect(roundsToZero(0.04)).toBe(true);
  expect(roundsToZero(-0.04)).toBe(true);
  expect(roundsToZero(0.05)).toBe(false);
  expect(roundsToZero(-0.05)).toBe(false);
});

describe("againstStreet", () => {
  test.each([
    [8.1, 6.6, "about 1.5 ft above your street"],
    [6.0, 6.6, "about 0.6 ft below your street"],
    [6.62, 6.6, "about level with your street"],
    // Below by exactly the rounding step: says the gap, never "level".
    [0, 0.05, "about 0.1 ft below your street"],
  ])("%s ft of water against a %s ft street", (water, street, phrase) => {
    expect(againstStreet(water, street)).toBe(phrase);
  });

  test("the risk reasons use the same phrase as the briefing text", () => {
    const { elevation, tides, seawall } = mockBriefing;
    const { peak } = assessRisk(elevation, tides, seawall);
    const [first] = assessRisk(elevation, tides, seawall).reasons;
    expect(first).toContain(againstStreet(peak.expectedFt, elevation.streetFt));
  });
});

test("dates and times read in Pacific time with plain spaces", () => {
  expect(formatDay(PEAK)).toBe("Thursday, Dec 24");
  expect(formatClock(PEAK)).toBe("8:26 AM");
  expect(formatWhen(PEAK)).toBe("Thu, Dec 24, 8:26 AM");
});

test("toPacificIso writes Pacific standard time without milliseconds", () => {
  expect(toPacificIso(Date.parse(PEAK))).toBe(PEAK);
  expect(toPacificIso(Date.parse("2026-12-24T16:26:00.123Z"))).toBe(PEAK);
});

test("PHONE finds differently written numbers that phoneDigits makes equal", () => {
  const found = "Call 949-644-3055 or (949) 644-3055.".match(PHONE) ?? [];
  expect(found).toHaveLength(2);
  expect(new Set(found.map(phoneDigits))).toEqual(new Set(["9496443055"]));
});
