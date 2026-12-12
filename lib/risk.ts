import type { Elevation, Risk, Seawall, Tides } from "./types";

/** Risk level from the expected peak. A seawall never lowers it. */
export const assessRisk: (elevation: Elevation, tides: Tides, seawall: Seawall) => Risk = () => {
  throw new Error("assessRisk is not implemented yet (issue #4)");
};
