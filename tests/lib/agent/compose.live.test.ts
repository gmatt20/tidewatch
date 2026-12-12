import { expect, test } from "vitest";
import { composeBrief } from "@/lib/agent/compose";
import { fallbackBrief } from "@/lib/agent/fallback";
import { hasClaudeKey } from "@/lib/agent/model";
import { factsFor, islandFacts } from "./facts";

const SOURCE = {
  title: "City sandbag page",
  url: "https://www.newportbeachca.gov/trending/community-issues/el-ni-o",
};
const research = {
  findings: [
    {
      claim: "Free prefilled sandbags are at the Corporation Yard, 592 Superior Ave, while supplies last.",
      sourceUrl: SOURCE.url,
    },
  ],
  sources: [SOURCE],
  resources: [],
};

test.skipIf(!hasClaudeKey()).each([
  ["high", islandFacts()],
  ["watch", factsFor(8.5, "watch")],
  ["low", factsFor(67.56, "low")],
] as const)("Claude writes a usable brief at %s risk", async (level, facts) => {
  const started = Date.now();
  const brief = await composeBrief(facts, research);
  console.log(level, `${Date.now() - started} ms`, JSON.stringify(brief, null, 2));

  expect(brief.summary).not.toBe(fallbackBrief(facts).summary);
  expect(brief.actions.length).toBeGreaterThanOrEqual(4);
});
