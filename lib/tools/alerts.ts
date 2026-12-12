import type { Alert } from "../types";

/** Active National Weather Service alerts for a point. Throws on failure. */
export const getAlerts: (lat: number, lon: number) => Promise<Alert[]> = async () => {
  throw new Error("getAlerts is not implemented yet (issue #4)");
};
