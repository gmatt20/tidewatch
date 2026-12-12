import type { Elevation } from "../types";

/** Street elevation from USGS. Throws BriefingError if no source answers. */
export const getStreetElevation: (lat: number, lon: number) => Promise<Elevation> = async () => {
  throw new Error("getStreetElevation is not implemented yet (issue #2)");
};
