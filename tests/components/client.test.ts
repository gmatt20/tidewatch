import { describe, expect, it, vi } from "vitest";
import { fetchBriefing } from "@/components/client";
import { mockBriefing } from "@/lib/mock";

const respond = (status: number, body: unknown) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));

describe("fetchBriefing", () => {
  it("returns the mock without calling the API when asked", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const result = await fetchBriefing("123 Marine Ave", { mock: true });
    expect(result).toEqual({ ok: true, briefing: mockBriefing, mock: true });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports a 501 as an error instead of showing sample data", async () => {
    respond(501, { error: { code: "NOT_IMPLEMENTED", message: "Not ready." } });
    const result = await fetchBriefing("123 Marine Ave");
    expect(result).toEqual({ ok: false, code: "NOT_IMPLEMENTED", message: "Not ready." });
  });

  it("returns a valid briefing from the API", async () => {
    respond(200, mockBriefing);
    const result = await fetchBriefing("123 Marine Ave");
    expect(result).toEqual({ ok: true, briefing: mockBriefing, mock: false });
  });

  it("asks for the cached briefing when requested", async () => {
    respond(200, mockBriefing);
    await fetchBriefing("123 Marine Ave", { cached: true });
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("/api/briefing?cached=1");
  });

  it("passes the API's error message through", async () => {
    respond(422, { error: { code: "OUT_OF_AREA", message: "That address isn't in Newport Beach." } });
    const result = await fetchBriefing("1 Main St, Boston");
    expect(result).toEqual({
      ok: false,
      code: "OUT_OF_AREA",
      message: "That address isn't in Newport Beach.",
    });
  });

  it("rejects a response that doesn't match the Briefing schema", async () => {
    respond(200, { summary: "missing everything else" });
    const result = await fetchBriefing("123 Marine Ave");
    expect(result).toMatchObject({ ok: false, code: "BAD_RESPONSE" });
  });

  it("reports a network failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    const result = await fetchBriefing("123 Marine Ave");
    expect(result).toMatchObject({ ok: false, code: "NETWORK" });
  });
});
