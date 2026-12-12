import { describe, expect, test } from "vitest";
import { assessRisk } from "@/lib/risk";
import { mockBriefing } from "@/lib/mock";
import { Risk, type Elevation, type Seawall, type Tides } from "@/lib/types";

const MARINE_AVE_FT = 6.62;
const BALBOA_BLVD_FT = 8.03;
const OCEAN_BLVD_FT = 67.56;

const street = (streetFt: number): Elevation => ({ streetFt, datum: "NAVD88", source: "seed" });

const wall = (heightFt: number | null): Seawall => ({
  heightFt,
  approximate: true,
  note: "Test wall",
  sourceUrl: null,
});
const unknownWall = wall(null);

/** The real Dec 22–26 predictions with a chosen harbor offset. */
function tidesWithOffset(expectedFt: number): Tides {
  const { tides } = mockBriefing;
  return {
    ...tides,
    offset: { ...tides.offset, expectedFt },
    peaks: tides.peaks.map((peak) => ({ ...peak, expectedFt: peak.predictedFt + expectedFt })),
  };
}
const kingTide = tidesWithOffset(1.15);

/** One day with round heights, so limits can be tested exactly. */
function onePeak(expectedFt: number, worstCaseFt: number): Tides {
  const peak = { t: "2026-12-24T08:26:00-08:00", predictedFt: 7, expectedFt, worstCaseFt };
  return { ...mockBriefing.tides, peaks: [peak] };
}

const reasonsFor = (...args: Parameters<typeof assessRisk>) => assessRisk(...args).reasons.join(" ");

describe("demo addresses", () => {
  test("123 Marine Ave is high", () => {
    const risk = assessRisk(street(MARINE_AVE_FT), kingTide, unknownWall);
    expect(risk.level).toBe("high");
    expect(risk.marginFt).toBeCloseTo(1.52, 2);
  });

  test("600 E Balboa Blvd is high by about 0.11 ft", () => {
    const risk = assessRisk(street(BALBOA_BLVD_FT), kingTide, unknownWall);
    expect(risk.level).toBe("high");
    expect(risk.marginFt).toBeCloseTo(0.11, 2);
  });

  test("600 E Balboa Blvd drops to watch at a 1.0 ft offset", () => {
    const risk = assessRisk(street(BALBOA_BLVD_FT), tidesWithOffset(1.0), unknownWall);
    expect(risk.level).toBe("watch");
    expect(risk.marginFt).toBeCloseTo(-0.04, 2);
  });

  test("2900 Ocean Blvd is low", () => {
    const risk = assessRisk(street(OCEAN_BLVD_FT), kingTide, unknownWall);
    expect(risk.level).toBe("low");
  });
});

describe("level limits", () => {
  test.each([
    { name: "expected peak at the street", expected: 8, worst: 8.5, streetFt: 8, level: "high" },
    { name: "expected peak just below the street", expected: 7.999, worst: 7.999, streetFt: 8, level: "watch" },
    { name: "expected peak exactly 1 ft below", expected: 7, worst: 7, streetFt: 8, level: "watch" },
    { name: "expected peak just over 1 ft below", expected: 6.999, worst: 6.999, streetFt: 8, level: "low" },
    { name: "only the worst case at the street", expected: 6, worst: 8, streetFt: 8, level: "watch" },
    { name: "worst case just below the street", expected: 6, worst: 7.999, streetFt: 8, level: "low" },
  ])("$name is $level", ({ expected, worst, streetFt, level }) => {
    expect(assessRisk(street(streetFt), onePeak(expected, worst), unknownWall).level).toBe(level);
  });

  test("uses the day with the highest expected water", () => {
    const risk = assessRisk(street(MARINE_AVE_FT), kingTide, unknownWall);
    expect(risk.peak).toEqual(kingTide.peaks[2]);
    expect(risk.peak.t).toBe("2026-12-24T08:26:00-08:00");
  });
});

describe("seawall", () => {
  const highGround = street(20);

  test("water reaching a known wall raises low to watch", () => {
    const risk = assessRisk(highGround, onePeak(8, 8.5), wall(8));
    expect(risk).toMatchObject({ level: "watch", wallOvertopped: true });
  });

  test("water just below a known wall leaves the level alone", () => {
    const risk = assessRisk(highGround, onePeak(7.999, 8.5), wall(8));
    expect(risk).toMatchObject({ level: "low", wallOvertopped: false });
  });

  test("an unknown wall is reported as unknown, not as holding", () => {
    expect(assessRisk(highGround, onePeak(8, 8.5), unknownWall).wallOvertopped).toBeNull();
  });

  test("a tall wall never lowers the level", () => {
    const tallWall = wall(100);
    expect(assessRisk(street(8), onePeak(8, 8.5), tallWall).level).toBe("high");
    expect(assessRisk(street(8), onePeak(7.5, 7.5), tallWall).level).toBe("watch");
  });
});

describe("reasons", () => {
  test("give the peak, its time and the street height", () => {
    const reasons = reasonsFor(street(MARINE_AVE_FT), kingTide, unknownWall);
    expect(reasons).toContain(
      "Water is expected to peak near 8.1 ft on Thu, Dec 24, 8:26 AM, about 1.5 ft above your street (6.6 ft).",
    );
  });

  test("don't call a near tie '0.0 ft'", () => {
    const reasons = reasonsFor(street(BALBOA_BLVD_FT), tidesWithOffset(1.0), unknownWall);
    expect(reasons).toContain("about level with your street");
    expect(reasons).not.toContain("0.0 ft");
  });

  test("explain a watch that comes only from the worst case", () => {
    const reasons = reasonsFor(street(8), onePeak(6, 8.5), unknownWall);
    expect(reasons).toContain("In the city's worst-case scenario, it could reach about 8.5 ft");
  });

  test("say how far recent tides have run from predictions", () => {
    expect(reasonsFor(street(MARINE_AVE_FT), kingTide, unknownWall)).toContain(
      "Recent high tides have averaged about 1.2 ft above predictions.",
    );
    expect(reasonsFor(street(MARINE_AVE_FT), tidesWithOffset(-0.3), unknownWall)).toContain(
      "0.3 ft below predictions",
    );
  });

  test("say the wall height is unknown", () => {
    expect(reasonsFor(street(MARINE_AVE_FT), kingTide, unknownWall)).toContain(
      "We don't have a confirmed seawall height",
    );
  });

  test("say the expected water could go over the wall", () => {
    expect(reasonsFor(street(MARINE_AVE_FT), onePeak(8.5, 9), wall(8))).toContain(
      "could go over the nearby seawall (roughly 8.0 ft)",
    );
  });

  test("say the worst case could go over a wall the expected peak does not", () => {
    expect(reasonsFor(street(MARINE_AVE_FT), onePeak(8, 9), wall(8.5))).toContain(
      "the worst case could go over it",
    );
  });

  test("never present a wall as protection", () => {
    const reasons = reasonsFor(street(MARINE_AVE_FT), onePeak(8, 9), wall(12));
    expect(reasons).toContain("water can still come up through drains");
  });

  test("don't bring up seawalls on high ground", () => {
    expect(reasonsFor(street(OCEAN_BLVD_FT), kingTide, unknownWall)).not.toContain("seawall");
  });

  test("never promise what the water will do", () => {
    for (const streetFt of [MARINE_AVE_FT, BALBOA_BLVD_FT, OCEAN_BLVD_FT]) {
      for (const heightFt of [null, 7, 8.35, 12]) {
        expect(reasonsFor(street(streetFt), kingTide, wall(heightFt))).not.toMatch(/\bwill\b/);
      }
    }
  });
});

test("matches the shared contract", () => {
  const risk = assessRisk(street(MARINE_AVE_FT), kingTide, wall(8.35));
  expect(Risk.parse(risk)).toEqual(risk);
});
