/**
 * The reference street the hero plays before anyone enters an address:
 * Balboa Island, built only from backend sources. Tides come from
 * GET /api/tides; the street height, seawall and risk use the same seed,
 * lookup and rules as POST /api/briefing.
 */
import seeds from "@/data/elevation-seed.json";
import { mockBriefing } from "@/lib/mock";
import { assessRisk } from "@/lib/risk";
import { getSeawall } from "@/lib/tools/seawall";
import { DEFAULT_RANGE, type DateRange } from "@/lib/range";
import { Tides, type Briefing, type Elevation } from "@/lib/types";

const REFERENCE = seeds.points[0];

export async function fetchHeroBriefing(range: DateRange = DEFAULT_RANGE): Promise<Briefing | null> {
  try {
    const res = await fetch(`/api/tides?${new URLSearchParams(range)}`);
    if (!res.ok) return null;
    const tides = Tides.safeParse(await res.json());
    if (!tides.success) return null;

    const elevation: Elevation = { streetFt: REFERENCE.streetFt, datum: "NAVD88", source: "seed" };
    const seawall = getSeawall("Balboa Island");
    return {
      ...mockBriefing,
      location: { ...mockBriefing.location, lat: REFERENCE.lat, lon: REFERENCE.lon },
      elevation,
      seawall,
      tides: tides.data,
      risk: assessRisk(elevation, tides.data, seawall),
      alerts: [],
      actions: [],
      resources: [],
    };
  } catch {
    return null;
  }
}
