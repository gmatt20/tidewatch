import { beforeEach, describe, expect, test, vi } from "vitest";
import { DEFAULT_RANGE } from "@/lib/range";
import { fallbackBrief } from "@/lib/agent/fallback";
import { buildBriefing } from "@/lib/briefing";
import { BriefingError } from "@/lib/errors";
import { HttpError } from "@/lib/http";
import { assessRisk } from "@/lib/risk";
import { getSeawall } from "@/lib/tools/seawall";
import { Briefing } from "@/lib/types";
import { ADDRESS, ALERT, BRIEF, RESEARCH, steps, stubSteps } from "./briefing-steps";

vi.mock("@/lib/tools/geocode");
vi.mock("@/lib/tools/elevation");
vi.mock("@/lib/tools/tides");
vi.mock("@/lib/tools/alerts");
vi.mock("@/lib/agent/research");
vi.mock("@/lib/agent/compose");

const NO_RESEARCH = { findings: [], sources: [], resources: [] };

beforeEach(() => {
  stubSteps();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

async function rejection(promise: Promise<unknown>): Promise<BriefingError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(BriefingError);
  return error as BriefingError;
}

describe("buildBriefing", () => {
  test("puts the computed facts and the written brief together", async () => {
    const briefing = await buildBriefing(ADDRESS);

    const location = await steps.geocode.mock.results[0].value;
    const elevation = await steps.elevation.mock.results[0].value;
    const tides = await steps.tides.mock.results[0].value;
    const seawall = getSeawall(location.neighborhood);
    expect(Briefing.parse(briefing)).toEqual(briefing);
    expect(briefing).toMatchObject({
      location,
      elevation,
      tides,
      seawall,
      risk: assessRisk(elevation, tides, seawall),
      alerts: [ALERT],
      ...BRIEF,
      cached: false,
      degraded: [],
    });
  });

  test("stamps the time it was generated", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-12T20:00:00Z"), toFake: ["Date"] });
    try {
      const briefing = await buildBriefing(ADDRESS);
      expect(briefing.generatedAt).toBe("2026-12-12T12:00:00-08:00");
    } finally {
      vi.useRealTimers();
    }
  });

  test("geocodes the trimmed address", async () => {
    await buildBriefing(`   ${ADDRESS}\n`);
    expect(steps.geocode).toHaveBeenCalledWith(ADDRESS);
  });

  test("looks up elevation and alerts at the geocoded point", async () => {
    const briefing = await buildBriefing(ADDRESS);
    const { lat, lon } = briefing.location;
    expect(steps.elevation).toHaveBeenCalledWith(lat, lon);
    expect(steps.alerts).toHaveBeenCalledWith(lat, lon);
  });

  test("sends research the neighborhood only, never the address", async () => {
    await buildBriefing(ADDRESS);
    expect(steps.research).toHaveBeenCalledOnce();
    const [neighborhood, now] = steps.research.mock.calls[0];
    expect(neighborhood).toBe("Balboa Island");
    expect(now).toBeInstanceOf(Date);
    expect(JSON.stringify(steps.research.mock.calls)).not.toMatch(/marine/i);
  });

  test("writes the brief from the computed facts and the research", async () => {
    const briefing = await buildBriefing(ADDRESS);
    const { location, elevation, seawall, tides, risk, alerts } = briefing;
    expect(steps.compose).toHaveBeenCalledWith({ location, elevation, seawall, tides, risk, alerts }, RESEARCH, {
      range: DEFAULT_RANGE,
    });
  });

  test("starts elevation, tides, alerts and research together", async () => {
    let finishElevation!: () => void;
    const { elevation } = structuredClone((await import("@/lib/mock")).mockBriefing);
    steps.elevation.mockReturnValue(new Promise((resolve) => (finishElevation = () => resolve(elevation))));

    const pending = buildBriefing(ADDRESS);
    await vi.waitFor(() => expect(steps.elevation).toHaveBeenCalled());
    expect(steps.tides).toHaveBeenCalled();
    expect(steps.alerts).toHaveBeenCalled();
    expect(steps.research).toHaveBeenCalled();
    expect(steps.compose).not.toHaveBeenCalled();

    finishElevation();
    await pending;
    expect(steps.compose).toHaveBeenCalled();
  });

  describe("bad input", () => {
    test.each([
      ["too short", "1 A"],
      ["blank", "       "],
      ["too long", `${"1".repeat(190)} Marine Ave, Newport Beach`],
    ])("rejects an address that is %s", async (_, address) => {
      const error = await rejection(buildBriefing(address));
      expect(error.code).toBe("BAD_REQUEST");
      expect(steps.geocode).not.toHaveBeenCalled();
    });

    test("accepts 5 and 200 characters after trimming", async () => {
      await buildBriefing("  1 Ave  ".padEnd(5, "x"));
      await buildBriefing(` ${"a".repeat(200)} `);
      expect(steps.geocode).toHaveBeenCalledTimes(2);
    });
  });

  describe("when an optional step fails it still returns a briefing", () => {
    test("research: lists it in degraded and writes from empty research", async () => {
      steps.research.mockRejectedValue(new Error("Tavily is down"));
      const briefing = await buildBriefing(ADDRESS);
      expect(briefing.degraded).toEqual(["research"]);
      expect(steps.compose).toHaveBeenCalledWith(expect.anything(), NO_RESEARCH, { range: DEFAULT_RANGE });
      expect(briefing.summary).toBe(BRIEF.summary);
    });

    test("brief: lists it in degraded and uses the template text", async () => {
      steps.compose.mockRejectedValue(new Error("Claude timed out"));
      const briefing = await buildBriefing(ADDRESS);
      expect(briefing.degraded).toEqual(["brief"]);
      const { location, elevation, seawall, tides, risk, alerts } = briefing;
      const template = fallbackBrief({ location, elevation, seawall, tides, risk, alerts });
      expect(briefing.summary).toBe(template.summary);
      expect(briefing.resources).toEqual(template.resources);
      expect(briefing.actions.map((a) => a.id)).toEqual(template.actions.map((a) => a.id));
    });

    test("alerts: lists it in degraded with no alerts", async () => {
      steps.alerts.mockRejectedValue(new HttpError("api.weather.gov timed out after 10000 ms"));
      const briefing = await buildBriefing(ADDRESS);
      expect(briefing.degraded).toEqual(["alerts"]);
      expect(briefing.alerts).toEqual([]);
    });

    test("harbor gauge: lists the offset in degraded when it fell back", async () => {
      const tides = structuredClone(await steps.tides());
      tides.offset = { ...tides.offset, basis: "fallback", daysUsed: 0 };
      steps.tides.mockResolvedValue(tides);
      const briefing = await buildBriefing(ADDRESS);
      expect(briefing.degraded).toEqual(["offset"]);
      expect(briefing.tides.offset.basis).toBe("fallback");
    });

    test("everything optional: lists each gap once, in a fixed order", async () => {
      const tides = structuredClone(await steps.tides());
      tides.offset = { ...tides.offset, basis: "fallback", daysUsed: 0 };
      steps.tides.mockResolvedValue(tides);
      steps.alerts.mockRejectedValue(new Error("down"));
      steps.research.mockRejectedValue(new Error("down"));
      steps.compose.mockRejectedValue(new Error("down"));
      const briefing = await buildBriefing(ADDRESS);
      expect(briefing.degraded).toEqual(["research", "brief", "alerts", "offset"]);
      expect(Briefing.parse(briefing)).toEqual(briefing);
    });
  });

  describe("when a required step fails it throws", () => {
    test.each(["ADDRESS_NOT_FOUND", "OUT_OF_AREA", "DATA_UNAVAILABLE"] as const)(
      "geocode %s passes through unchanged",
      async (code) => {
        steps.geocode.mockRejectedValue(new BriefingError(code, "Plain message."));
        const error = await rejection(buildBriefing(ADDRESS));
        expect(error.code).toBe(code);
        expect(error.message).toBe("Plain message.");
        expect(steps.research).not.toHaveBeenCalled();
      },
    );

    test("elevation", async () => {
      steps.elevation.mockRejectedValue(new BriefingError("DATA_UNAVAILABLE", "Elevation is down."));
      const error = await rejection(buildBriefing(ADDRESS));
      expect(error.code).toBe("DATA_UNAVAILABLE");
      expect(steps.compose).not.toHaveBeenCalled();
    });

    test("tide predictions, turning an unexpected error into DATA_UNAVAILABLE", async () => {
      steps.tides.mockRejectedValue(new HttpError("api.tidesandcurrents.noaa.gov returned HTTP 500", 500));
      const error = await rejection(buildBriefing(ADDRESS));
      expect(error.code).toBe("DATA_UNAVAILABLE");
      expect(steps.compose).not.toHaveBeenCalled();
    });
  });

  describe("logging", () => {
    test("logs how long each step took", async () => {
      await buildBriefing(ADDRESS);
      const lines = vi.mocked(console.info).mock.calls.map((c) => c.join(" "));
      for (const step of ["geocode", "elevation", "tides", "alerts", "research", "brief", "total"]) {
        expect(lines.some((l) => new RegExp(`\\b${step}\\b.*\\d+ ms`).test(l))).toBe(true);
      }
    });

    test("never logs the address, even when steps fail", async () => {
      steps.research.mockRejectedValue(new Error(`research failed for ${ADDRESS}`));
      steps.compose.mockRejectedValue(new Error(`compose failed for ${ADDRESS}`));
      steps.elevation.mockRejectedValue(new Error(`no elevation at ${ADDRESS}`));
      await buildBriefing(ADDRESS).catch(() => {});
      const logged = [...vi.mocked(console.info).mock.calls, ...vi.mocked(console.warn).mock.calls]
        .flat()
        .map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : JSON.stringify(x)))
        .join("\n");
      expect(logged).not.toMatch(/marine/i);
    });
  });
});
