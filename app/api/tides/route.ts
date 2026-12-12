/**
 * GET returns this week's Tides for the harbor (station-wide, feet NAVD88).
 * The hero city plays these before anyone enters an address. Read-only: it
 * reuses getTides from the briefing pipeline, including its cache.
 */
import { getTides } from "@/lib/tools/tides";

export const runtime = "nodejs";

export async function GET() {
  try {
    return Response.json(await getTides());
  } catch {
    return Response.json(
      { error: { code: "DATA_UNAVAILABLE", message: "Tide predictions are unavailable right now." } },
      { status: 503 },
    );
  }
}
