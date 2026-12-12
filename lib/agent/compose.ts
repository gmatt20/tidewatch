import type { Brief, Facts, Research } from "../types";

/** Writes the briefing text with Claude, then checks its numbers and sources. */
export const composeBrief: (facts: Facts, research: Research) => Promise<Brief> = async () => {
  throw new Error("composeBrief is not implemented yet (issue #6)");
};
