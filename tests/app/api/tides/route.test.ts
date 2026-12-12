import { describe, expect, test, vi } from "vitest";
import { GET } from "@/app/api/tides/route";
import { mockBriefing } from "@/lib/mock";
import { getTides } from "@/lib/tools/tides";

vi.mock("@/lib/tools/tides");

describe("GET /api/tides", () => {
  test("returns the tides from the briefing pipeline", async () => {
    vi.mocked(getTides).mockResolvedValue(mockBriefing.tides);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(mockBriefing.tides);
  });

  test("returns a plain 503 when predictions are unavailable", async () => {
    vi.mocked(getTides).mockRejectedValue(new Error("NOAA down"));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: { code: "DATA_UNAVAILABLE", message: "Tide predictions are unavailable right now." },
    });
  });
});
