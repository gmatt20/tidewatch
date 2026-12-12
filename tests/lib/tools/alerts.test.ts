import { describe, expect, test, vi } from "vitest";
import { getAlerts } from "@/lib/tools/alerts";
import { Alert } from "@/lib/types";
// Recorded 2026-12-12. `coastal` is the statewide feed cut down to two alerts.
import coastal from "../../fixtures/alerts/coastal.json";
import none from "../../fixtures/alerts/none.json";

const MARINE_AVE = [33.604785, -117.889857] as const;

/** Answers every request the same way and records the calls. */
function stubNws(body: unknown, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  });
  return calls;
}

/** The recorded feed with some properties of its first alert replaced. */
function withFirstAlert(changes: Record<string, unknown>) {
  const [first, ...rest] = coastal.features;
  return {
    ...coastal,
    features: [{ ...first, properties: { ...first.properties, ...changes } }, ...rest],
  };
}

describe("getAlerts", () => {
  test("maps a recorded alert to the shared contract", async () => {
    stubNws(coastal);

    const alerts = await getAlerts(...MARINE_AVE);

    expect(alerts).toHaveLength(2);
    expect(alerts[0]).toEqual({
      event: "High Surf Advisory",
      headline:
        "High Surf Advisory issued December 12 at 10:03AM PST until December 12 at 9:00PM PST by NWS Los Angeles/Oxnard CA",
      severity: "Minor",
      onset: "2026-12-12T10:03:00-08:00",
      ends: "2026-12-12T21:00:00-08:00",
      url: "https://api.weather.gov/alerts/urn:oid:2.49.0.1.840.0.30ffbea9fde801a7d78699ad3e59e4cf042234e2.001.1",
    });
    for (const alert of alerts) expect(Alert.parse(alert)).toEqual(alert);
  });

  test("returns an empty list when nothing is active", async () => {
    stubNws(none);
    await expect(getAlerts(...MARINE_AVE)).resolves.toEqual([]);
  });

  test("asks for the point to 4 decimals, with a User-Agent", async () => {
    const calls = stubNws(none);

    await getAlerts(...MARINE_AVE);

    expect(calls[0].url).toBe("https://api.weather.gov/alerts/active?point=33.6048,-117.8899");
    expect(new Headers(calls[0].init.headers).get("User-Agent")).toBeTruthy();
  });

  test("leaves out test messages", async () => {
    stubNws(withFirstAlert({ status: "Test" }));

    const alerts = await getAlerts(...MARINE_AVE);

    expect(alerts.map((alert) => alert.event)).toEqual(["Beach Hazards Statement"]);
  });

  test("keeps an unknown end time unknown instead of using the message expiry", async () => {
    stubNws(withFirstAlert({ onset: null, ends: null }));

    const [alert] = await getAlerts(...MARINE_AVE);

    expect(alert).toMatchObject({ onset: null, ends: null });
  });

  test("uses the event name when there is no headline", async () => {
    stubNws(withFirstAlert({ headline: null }));

    const [alert] = await getAlerts(...MARINE_AVE);

    expect(alert.headline).toBe("High Surf Advisory");
  });

  test("throws when the service is down", async () => {
    stubNws({ title: "Service Unavailable", status: 503 }, 503);
    await expect(getAlerts(...MARINE_AVE)).rejects.toThrow("HTTP 503");
  });

  test("throws on a 200 without an alert list, rather than reporting no alerts", async () => {
    stubNws({ title: "Unexpected Problem" });
    await expect(getAlerts(...MARINE_AVE)).rejects.toThrow("unexpected format");
  });
});
