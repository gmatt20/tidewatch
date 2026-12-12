import type { Neighborhood, Seawall } from "../types";

/** Approximate seawall height, or null when no confirmed height is known. */
export const getSeawall: (neighborhood: Neighborhood) => Seawall = () => {
  throw new Error("getSeawall is not implemented yet (issue #4)");
};
