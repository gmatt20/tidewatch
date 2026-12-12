import { describe, expect, test } from "vitest";
import { getSeawall } from "@/lib/tools/seawall";
import { Neighborhood, Seawall } from "@/lib/types";

describe("getSeawall", () => {
  test("gives Balboa Island's lowest surveyed wall plus the 9-inch cap", () => {
    const seawall = getSeawall("Balboa Island");

    // 7.6 ft NAVD88 in the city's 2010 survey + 0.75 ft
    expect(seawall.heightFt).toBeCloseTo(8.35, 5);
    expect(seawall.sourceUrl).toContain("newportbeachca.gov");
  });

  test("says how the Balboa Island height was worked out", () => {
    const { note } = getSeawall("Balboa Island");

    expect(note).toMatch(/approximate/i);
    expect(note).toContain("2010");
    expect(note).toContain("9-inch cap");
  });

  test.each(Neighborhood.options.filter((name) => name !== "Balboa Island"))(
    "has no confirmed height for %s, and says so",
    (neighborhood) => {
      const seawall = getSeawall(neighborhood);

      expect(seawall).toMatchObject({ heightFt: null, sourceUrl: null });
      expect(seawall.note).toMatch(/no confirmed seawall height/i);
    },
  );

  test.each(Neighborhood.options)("matches the shared contract for %s", (neighborhood) => {
    const seawall = getSeawall(neighborhood);
    expect(Seawall.parse(seawall)).toEqual(seawall);
  });
});
