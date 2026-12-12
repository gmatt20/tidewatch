import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { maxDuration, POST, runtime } from "@/app/api/briefing/route";
import { BriefingError } from "@/lib/errors";
import { mockBriefing } from "@/lib/mock";
import { Briefing } from "@/lib/types";
import { ADDRESS, steps, stubSteps } from "../../../lib/briefing-steps";

vi.mock("@/lib/tools/geocode");
vi.mock("@/lib/tools/elevation");
vi.mock("@/lib/tools/tides");
vi.mock("@/lib/tools/alerts");
vi.mock("@/lib/agent/research");
vi.mock("@/lib/agent/compose");

const URL_LIVE = "http://localhost:3000/api/briefing";
const URL_CACHED = `${URL_LIVE}?cached=1`;

function post(body: unknown, url = URL_LIVE) {
  return POST(
    new Request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  const body = await response.json();
  expect(body).toEqual({ error: { code, message: expect.any(String) } });
  expect(body.error.message).not.toMatch(/marine/i);
}

beforeEach(() => {
  stubSteps();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

test("runs on Node with a 120 second limit", () => {
  expect(runtime).toBe("nodejs");
  expect(maxDuration).toBe(120);
});

describe("POST /api/briefing", () => {
  test("returns a briefing for an address", async () => {
    const response = await post({ address: ADDRESS });
    expect(response.status).toBe(200);
    const body = Briefing.parse(await response.json());
    expect(body.cached).toBe(false);
    expect(body.degraded).toEqual([]);
    expect(body.location.neighborhood).toBe("Balboa Island");
    expect(steps.geocode).toHaveBeenCalledWith(ADDRESS);
  });

  describe("degraded but still 200", () => {
    test.each([
      ["research", () => steps.research.mockRejectedValue(new Error("down"))],
      ["brief", () => steps.compose.mockRejectedValue(new Error("down"))],
      ["alerts", () => steps.alerts.mockRejectedValue(new Error("down"))],
      [
        "offset",
        () =>
          steps.tides.mockResolvedValue({
            ...structuredClone(mockBriefing.tides),
            offset: { ...mockBriefing.tides.offset, basis: "fallback" as const, daysUsed: 0 },
          }),
      ],
    ])("%s", async (gap, fail) => {
      fail();
      const response = await post({ address: ADDRESS });
      expect(response.status).toBe(200);
      const body = Briefing.parse(await response.json());
      expect(body.degraded).toEqual([gap]);
    });
  });

  describe("bad requests", () => {
    test.each([
      ["a body that is not JSON", "{ address: "],
      ["no address", {}],
      ["an address that is not a string", { address: 123 }],
      ["an array body", [ADDRESS]],
      ["null", null],
      ["an address shorter than 5 characters", { address: " 1 A " }],
      ["an address longer than 200 characters", { address: "x".repeat(201) }],
    ])("rejects %s with 400", async (_, body) => {
      await expectError(await post(body), 400, "BAD_REQUEST");
      expect(steps.geocode).not.toHaveBeenCalled();
    });
  });

  describe("errors", () => {
    test.each([
      ["ADDRESS_NOT_FOUND", 422],
      ["OUT_OF_AREA", 422],
      ["DATA_UNAVAILABLE", 503],
    ] as const)("geocode %s returns %i", async (code, status) => {
      steps.geocode.mockRejectedValue(new BriefingError(code, "Plain message."));
      await expectError(await post({ address: ADDRESS }), status, code);
    });

    test("elevation failure returns 503", async () => {
      steps.elevation.mockRejectedValue(new BriefingError("DATA_UNAVAILABLE", "Elevation is down."));
      await expectError(await post({ address: ADDRESS }), 503, "DATA_UNAVAILABLE");
    });

    test("tide failure returns 503", async () => {
      steps.tides.mockRejectedValue(new Error("NOAA is down"));
      await expectError(await post({ address: ADDRESS }), 503, "DATA_UNAVAILABLE");
    });

    test("an unexpected error returns 503 without its message or the address", async () => {
      steps.geocode.mockRejectedValue(new Error(`boom at ${ADDRESS}`));
      const response = await post({ address: ADDRESS });
      await expectError(response, 503, "DATA_UNAVAILABLE");
      const logged = JSON.stringify([
        vi.mocked(console.info).mock.calls,
        vi.mocked(console.warn).mock.calls,
        vi.mocked(console.error).mock.calls,
      ]);
      expect(logged).not.toMatch(/marine/i);
    });
  });

  describe("?cached=1", () => {
    let root: string;

    beforeEach(async () => {
      root = await mkdtemp(path.join(tmpdir(), "tidewatch-route-"));
      await mkdir(path.join(root, "data", "cache"), { recursive: true });
      vi.spyOn(process, "cwd").mockReturnValue(root);
    });

    afterEach(async () => {
      await rm(root, { recursive: true, force: true });
    });

    const saved = { ...mockBriefing, summary: "From the cache.", cached: false };

    test("serves the saved briefing without running any step", async () => {
      await writeFile(path.join(root, "data", "cache", "123-marine-ave-newport-beach-ca.json"), JSON.stringify(saved));
      const response = await post({ address: ADDRESS }, URL_CACHED);
      expect(response.status).toBe(200);
      const body = Briefing.parse(await response.json());
      expect(body).toEqual({ ...saved, cached: true });
      expect(steps.geocode).not.toHaveBeenCalled();
    });

    test("runs live when there is no saved briefing", async () => {
      const response = await post({ address: ADDRESS }, URL_CACHED);
      expect(response.status).toBe(200);
      const body = Briefing.parse(await response.json());
      expect(body.cached).toBe(false);
      expect(steps.geocode).toHaveBeenCalledOnce();
    });

    test("runs live when the saved briefing no longer fits the schema", async () => {
      await writeFile(
        path.join(root, "data", "cache", "123-marine-ave-newport-beach-ca.json"),
        JSON.stringify({ ...saved, degraded: ["everything"] }),
      );
      const body = await (await post({ address: ADDRESS }, URL_CACHED)).json();
      expect(body.cached).toBe(false);
    });

    test("ignores the cache without cached=1", async () => {
      await writeFile(path.join(root, "data", "cache", "123-marine-ave-newport-beach-ca.json"), JSON.stringify(saved));
      const body = await (await post({ address: ADDRESS })).json();
      expect(body.cached).toBe(false);
      expect(steps.geocode).toHaveBeenCalledOnce();
    });

    test("can't be pointed at a file outside data/cache", async () => {
      await writeFile(path.join(root, "data", "secret.json"), JSON.stringify(saved));
      await writeFile(path.join(root, "secret.json"), JSON.stringify(saved));
      for (const address of ["../secret.json", "../../secret", "../secret"]) {
        steps.geocode.mockClear();
        const response = await post({ address }, URL_CACHED);
        const body = await response.json();
        expect(body.summary).not.toBe("From the cache.");
        expect(steps.geocode).toHaveBeenCalledOnce();
      }
    });

    test("still validates the address before reading the cache", async () => {
      await expectError(await post({ address: "../" }, URL_CACHED), 400, "BAD_REQUEST");
    });
  });
});
