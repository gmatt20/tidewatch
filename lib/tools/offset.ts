import type { Offset } from "../types";

/** How far the harbor is running above predictions. Falls back instead of throwing. */
export const getHarborOffset: () => Promise<Offset> = async () => {
  throw new Error("getHarborOffset is not implemented yet (issue #3)");
};
