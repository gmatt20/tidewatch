import type { Brief, Facts } from "../types";

/** Template briefing for when Claude is unavailable. Must never fail. */
export const fallbackBrief: (facts: Facts) => Brief = () => {
  throw new Error("fallbackBrief is not implemented yet (issue #6)");
};
