import type { Briefing } from "./types";

/** Runs every step for one address. Throws BriefingError. */
export const buildBriefing: (address: string) => Promise<Briefing> = async () => {
  throw new Error("buildBriefing is not implemented yet (issue #7)");
};
