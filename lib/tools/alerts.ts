import { z } from "zod";
import { fetchJson } from "../http";
import type { Alert } from "../types";

const Time = z.iso.datetime({ offset: true }).nullable();

const NwsAlerts = z.object({
  features: z.array(
    z.object({
      id: z.url({ protocol: /^https$/ }),
      properties: z.object({
        status: z.string(),
        event: z.string(),
        headline: z.string().nullish(),
        severity: z.string(),
        onset: Time,
        // `expires` is when the message goes stale, not when the hazard ends.
        ends: Time,
      }),
    }),
  ),
});

/** Active National Weather Service alerts for a point. Throws on failure. */
export async function getAlerts(lat: number, lon: number): Promise<Alert[]> {
  // The service takes at most 4 decimals, which is still within about 10 m.
  const point = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const body = await fetchJson(`https://api.weather.gov/alerts/active?point=${point}`);

  const parsed = NwsAlerts.safeParse(body);
  if (!parsed.success) throw new Error("api.weather.gov returned alerts in an unexpected format");

  return parsed.data.features
    .filter(({ properties }) => properties.status === "Actual")
    .map(({ id, properties: { event, headline, severity, onset, ends } }) => ({
      event,
      headline: headline || event,
      severity,
      onset,
      ends,
      url: id,
    }));
}
