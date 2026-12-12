/**
 * GET returns Tides for a window (station-wide, feet NAVD88): `?start=&end=`
 * as YYYY-MM-DD, defaulting to the Dec 22-26, 2026 king tides. The hero city
 * plays these before anyone enters an address. Read-only: it reuses getTides
 * from the briefing pipeline, including its cache.
 */
import { BriefingError } from "@/lib/errors";
import { parseRange } from "@/lib/range";
import { getTides } from "@/lib/tools/tides";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const range = parseRange(params.get("start") ?? undefined, params.get("end") ?? undefined);
    return Response.json(await getTides(range));
  } catch (error) {
    if (error instanceof BriefingError && error.code === "BAD_REQUEST") {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
    }
    return Response.json(
      { error: { code: "DATA_UNAVAILABLE", message: "Tide predictions are unavailable right now." } },
      { status: 503 },
    );
  }
}
