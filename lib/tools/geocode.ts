import type { Location } from "../types";

/** Turns an address into a location inside Newport Beach. Throws BriefingError. */
export const geocode: (address: string) => Promise<Location> = async () => {
  throw new Error("geocode is not implemented yet (issue #2)");
};
