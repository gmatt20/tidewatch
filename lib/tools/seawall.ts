import type { Neighborhood, Seawall } from "../types";

/**
 * Lowest wall around Balboa Island in the city's 2010 survey, feet NAVD88.
 * Little Balboa Island and the Grand Canal side are higher, at 8.5 ft or more.
 */
const BALBOA_ISLAND_SURVEY_FT = 7.6;
/** Cap added to the north, south and west sides in 2017–18 (9 inches). */
const BALBOA_ISLAND_CAP_FT = 9 / 12;

const BALBOA_ISLAND: Seawall = {
  heightFt: BALBOA_ISLAND_SURVEY_FT + BALBOA_ISLAND_CAP_FT,
  approximate: true,
  note:
    "Approximate height of the lowest stretch of wall: the city's 2010 survey plus the 9-inch cap added later. " +
    "It is not a new measurement, the wall has openings for docks and beaches, and other stretches are higher.",
  sourceUrl: "https://www.newportbeachca.gov/home/showdocument?id=16107",
};

const UNKNOWN: Seawall = {
  heightFt: null,
  approximate: true,
  note:
    "We have no confirmed seawall height for this area. Walls here can differ from one property to the next, " +
    "and the city raised some public walls in late 2026.",
  sourceUrl: null,
};

/** Approximate seawall height, or null when no confirmed height is known. */
export function getSeawall(neighborhood: Neighborhood): Seawall {
  return neighborhood === "Balboa Island" ? BALBOA_ISLAND : UNKNOWN;
}
