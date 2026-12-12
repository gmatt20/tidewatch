import { expect, test } from "vitest";
import { Tides } from "@/lib/types";
import { getTides } from "@/lib/tools/tides";

// Calls NOAA and the BYBC1 gauge for real. Run with `npm run test:live`.
test("getTides works against the live services", async () => {
  const started = Date.now();
  const tides = await getTides();
  const seconds = (Date.now() - started) / 1000;

  expect(Tides.parse(tides)).toEqual(tides);
  expect(tides.mllwToNavd88Ft).toBeCloseTo(-0.18, 2);
  const dec24 = tides.peaks.find((p) => p.t.startsWith("2026-12-24"))!;
  expect(dec24.t).toBe("2026-12-24T08:26:00-08:00");
  expect(dec24.predictedFt).toBeCloseTo(6.989, 2);
  // The offset moves day to day. Report it instead of pinning it.
  expect(tides.offset.basis).toBe("harbor-gauge");
  console.info(
    `getTides: ${seconds.toFixed(1)} s, offset ${tides.offset.expectedFt.toFixed(3)} ft over ${tides.offset.daysUsed} days, Dec 24 expected ${dec24.expectedFt.toFixed(2)} ft`,
  );
});
