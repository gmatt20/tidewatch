import type { Neighborhood, Research } from "../types";

/** Finds sourced local guidance with Claude and Tavily. Never pass it an address. */
export const researchLocal: (neighborhood: Neighborhood, now: Date) => Promise<Research> = async () => {
  throw new Error("researchLocal is not implemented yet (issue #5)");
};
