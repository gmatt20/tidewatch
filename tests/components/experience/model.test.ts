import { describe, expect, it } from "vitest";
import {
  extraFor,
  formatDuration,
  maxPredicted,
  minutesAbove,
  predictedAt,
  sampleSeries,
  spansAbove,
  sunElevationDeg,
  toPoints,
  waterStatus,
} from "@/components/experience/model";
import { mockBriefing } from "@/lib/mock";

const points = toPoints(mockBriefing);

describe("predictedAt", () => {
  it("returns exact values at sample times", () => {
    expect(predictedAt(points, points[10].ms)).toBeCloseTo(points[10].ft, 6);
  });

  it("interpolates between samples", () => {
    const mid = (points[10].ms + points[11].ms) / 2;
    const v = predictedAt(points, mid);
    expect(v).toBeGreaterThan(Math.min(points[10].ft, points[11].ft) - 0.1);
    expect(v).toBeLessThan(Math.max(points[10].ft, points[11].ft) + 0.1);
  });

  it("clamps outside the series", () => {
    expect(predictedAt(points, points[0].ms - 1e9)).toBe(points[0].ft);
    expect(predictedAt(points, points.at(-1)!.ms + 1e9)).toBe(points.at(-1)!.ft);
  });
});

describe("extraFor", () => {
  const { offset } = mockBriefing.tides;
  it("maps scenarios to extra water", () => {
    expect(extraFor("predicted", offset, 3)).toBe(0);
    expect(extraFor("expected", offset, 3)).toBe(offset.expectedFt);
    expect(extraFor("worst", offset, 3)).toBe(offset.worstCaseFt);
    expect(extraFor("custom", offset, 3)).toBe(3);
  });
});

describe("waterStatus", () => {
  it("reports water below the street", () => {
    expect(waterStatus(6.2, 6.6, 9).label).toBe("0.4 ft below your street");
  });

  it("reports water above the street but held by the wall", () => {
    expect(waterStatus(8.1, 6.6, 9)).toMatchObject({ state: "above-street", label: "1.5 ft above your street" });
  });

  it("reports water over the wall", () => {
    expect(waterStatus(9.3, 6.6, 9)).toMatchObject({ state: "over-wall", label: "0.3 ft over the wall" });
  });

  it("handles an unknown wall", () => {
    expect(waterStatus(9.3, 6.6, null)).toMatchObject({ state: "above-street", vsWallFt: null });
  });
});

describe("minutesAbove", () => {
  it("is zero when the threshold is above every tide", () => {
    expect(minutesAbove(points, 20, 0)).toBe(0);
  });

  it("grows with more extra water", () => {
    const street = mockBriefing.elevation.streetFt;
    expect(minutesAbove(points, street, 2)).toBeGreaterThan(minutesAbove(points, street, 1));
  });
});

describe("sunElevationDeg", () => {
  const { lat, lon } = mockBriefing.location;
  it("is high at local noon and below the horizon at midnight", () => {
    expect(sunElevationDeg(Date.parse("2026-12-24T12:00:00-08:00"), lat, lon)).toBeGreaterThan(25);
    expect(sunElevationDeg(Date.parse("2026-12-24T00:00:00-08:00"), lat, lon)).toBeLessThan(-30);
  });
});

describe("spansAbove", () => {
  const street = mockBriefing.elevation.streetFt;

  it("adds up to minutesAbove", () => {
    const spans = spansAbove(points, street, 1.15);
    const total = spans.reduce((sum, s) => sum + (s.endMs - s.startMs) / 60_000, 0);
    expect(total).toBe(minutesAbove(points, street, 1.15));
  });

  it("finds one stretch per morning high tide", () => {
    const spans = spansAbove(points, street, 1.15);
    expect(spans).toHaveLength(5);
    spans.forEach((s) => expect(s.endMs).toBeGreaterThan(s.startMs));
  });

  it("is empty when the water never gets there", () => {
    expect(spansAbove(points, 20, 0)).toEqual([]);
  });
});

describe("maxPredicted", () => {
  it("is at least the highest sample and near the highest peak", () => {
    const max = maxPredicted(points);
    expect(max).toBeGreaterThanOrEqual(Math.max(...points.map((p) => p.ft)));
    expect(max).toBeCloseTo(mockBriefing.risk.peak.predictedFt, 1);
  });
});

describe("sampleSeries", () => {
  it("covers the series end to end", () => {
    const s = sampleSeries(points, 50);
    expect(s).toHaveLength(50);
    expect(s[0]).toEqual(points[0]);
    expect(s[49].ms).toBe(points.at(-1)!.ms);
  });
});

describe("formatDuration", () => {
  it("formats hours and minutes", () => {
    expect(formatDuration(200)).toBe("3 h 20 m");
    expect(formatDuration(40)).toBe("40 m");
    expect(formatDuration(120)).toBe("2 h");
    expect(formatDuration(0)).toBe("0 m");
  });
});
