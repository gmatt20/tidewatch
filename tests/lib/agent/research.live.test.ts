import { expect, test } from "vitest";
import { hasClaudeKey } from "@/lib/agent/model";
import { ALLOWED_DOMAINS, researchLocal } from "@/lib/agent/research";
import { Research } from "@/lib/types";

const hasKeys = hasClaudeKey() && !!process.env.TAVILY_API_KEY;

test.skipIf(!hasKeys)("finds at least 3 sourced findings for Balboa Island", async () => {
  const started = Date.now();
  const research = await researchLocal("Balboa Island", new Date());
  console.log(`${Date.now() - started} ms`, JSON.stringify(research, null, 2));

  expect(Research.parse(research)).toEqual(research);
  expect(research.findings.length).toBeGreaterThanOrEqual(3);
  const cited = new Set(research.sources.map((s) => s.url));
  for (const { sourceUrl } of research.findings) {
    expect(cited.has(sourceUrl)).toBe(true);
    const host = new URL(sourceUrl).hostname;
    expect(ALLOWED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))).toBe(true);
  }
});
