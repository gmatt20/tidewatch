import { describe, expect, test } from "vitest";
import { mockBriefing } from "@/lib/mock";
import { Briefing } from "@/lib/types";

describe("mockBriefing", () => {
  test("is a valid Briefing", () => {
    expect(Briefing.parse(mockBriefing)).toEqual(mockBriefing);
  });

  test("uses the measured Balboa Island numbers", () => {
    const { risk, elevation, tides } = mockBriefing;
    expect(elevation.streetFt).toBeCloseTo(6.62, 2);
    expect(tides.peaks).toHaveLength(5);
    expect(risk.level).toBe("high");
    expect(risk.peak.t).toBe("2026-12-24T08:26:00-08:00");
    expect(risk.peak.predictedFt).toBeCloseTo(6.989, 3);
    expect(risk.peak.expectedFt).toBeCloseTo(8.14, 2);
    expect(risk.peak.worstCaseFt).toBeCloseTo(8.82, 2);
    expect(risk.marginFt).toBeCloseTo(risk.peak.expectedFt - elevation.streetFt, 6);
  });

  test("covers Dec 22 to 26 with a rising time series", () => {
    const times = mockBriefing.tides.series.map((point) => Date.parse(point.t));
    expect(mockBriefing.tides.series[0].t).toBe("2026-12-22T00:00:00-08:00");
    expect(mockBriefing.tides.series.at(-1)!.t).toBe("2026-12-26T23:30:00-08:00");
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
});

describe("Briefing", () => {
  const withChange = (change: (briefing: Briefing) => void) => {
    const copy = structuredClone(mockBriefing);
    change(copy);
    return Briefing.safeParse(copy).success;
  };

  test("accepts an unknown seawall height", () => {
    expect(
      withChange((b) => {
        b.seawall.heightFt = null;
        b.seawall.sourceUrl = null;
        b.risk.wallOvertopped = null;
      }),
    ).toBe(true);
  });

  test("rejects a height that is not a number", () => {
    expect(withChange((b) => void (b.elevation.streetFt = Number.NaN))).toBe(false);
  });

  test("rejects a time without a UTC offset", () => {
    expect(withChange((b) => void (b.risk.peak.t = "2026-12-24T08:26:00"))).toBe(false);
  });

  test("rejects a source link that is not http or https", () => {
    expect(withChange((b) => void (b.actions[0].sources[0].url = "javascript:alert(1)"))).toBe(
      false,
    );
  });

  test("rejects an unknown neighborhood", () => {
    expect(
      withChange((b) => void ((b.location as { neighborhood: string }).neighborhood = "Irvine")),
    ).toBe(false);
  });
});
