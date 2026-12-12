import { MockLanguageModelV3 } from "ai/test";
import { describe, expect, test } from "vitest";
import { composeBrief } from "@/lib/agent/compose";
import { fallbackBrief } from "@/lib/agent/fallback";
import { Brief, type Research } from "@/lib/types";
import { factsFor, islandFacts, NOW } from "./facts";

const SANDBAG_PAGE = {
  title: "City sandbag page",
  url: "https://www.newportbeachca.gov/trending/community-issues/el-ni-o",
};
const CLOSURE_PAGE = {
  title: "City closures",
  url: "https://www.newportbeachca.gov/Home/Components/News/News/44932/2720",
};

const research: Research = {
  findings: [
    {
      claim: "Free prefilled sandbags are at 592 Superior Ave. Call 949-644-3055.",
      sourceUrl: SANDBAG_PAGE.url,
    },
    { claim: "The Wedge is temporarily closed.", sourceUrl: CLOSURE_PAGE.url },
  ],
  sources: [SANDBAG_PAGE, CLOSURE_PAGE],
  resources: [
    { name: "Corporation Yard", detail: "Sandbags", url: SANDBAG_PAGE.url, phone: "949-644-3055" },
  ],
};
const noResearch: Research = { findings: [], sources: [], resources: [] };

const GOOD_SUMMARY =
  "The highest water is expected Thursday, Dec 24 at 8:26 AM, near 8.1 ft. " +
  "That is about 1.5 ft above your street.";

const action = (topic: string, change: object = {}) => ({
  topic,
  title: `Do ${topic}`,
  detail: "Plain advice.",
  deadline: null as string | null,
  sourceUrls: [] as string[],
  ...change,
});
const FOUR_ACTIONS = ["sandbags", "seawall", "vehicles", "alerts"].map((t) => action(t));

type Reply = { summary?: string; actions?: object[] };
type Finish = "stop" | "length" | "content-filter" | "error";

/** A model that answers with the given text, as Claude would. */
function modelReplying(reply: Reply | string, finish: Finish = "stop") {
  const text =
    typeof reply === "string"
      ? reply
      : JSON.stringify({ summary: GOOD_SUMMARY, actions: FOUR_ACTIONS, ...reply });
  return new MockLanguageModelV3({
    doGenerate: async () => ({
      content: [{ type: "text", text }],
      finishReason: { unified: finish, raw: undefined },
      usage: {
        inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 1, text: 1, reasoning: undefined },
      },
      warnings: [],
    }),
  });
}

const compose = (reply: Reply, from: Research = research) =>
  composeBrief(islandFacts(), from, { model: modelReplying(reply), now: NOW });

describe("composeBrief", () => {
  test("returns Claude's text with the titles of the real sources", async () => {
    const brief = await compose({
      actions: [
        action("sandbags", { sourceUrls: [SANDBAG_PAGE.url] }),
        ...FOUR_ACTIONS.slice(1),
      ],
    });
    expect(Brief.parse(brief)).toEqual(brief);
    expect(brief.summary).toBe(GOOD_SUMMARY);
    expect(brief.actions[0]).toMatchObject({ title: "Do sandbags", sources: [SANDBAG_PAGE] });
  });

  test("works without any research", async () => {
    const brief = await compose({}, noResearch);
    expect(brief.summary).toBe(GOOD_SUMMARY);
    expect(brief.resources.length).toBeGreaterThan(0);
  });

  describe("what Claude is sent", () => {
    test("never includes the address, ZIP or coordinates", async () => {
      const model = modelReplying({});
      await composeBrief(islandFacts(), research, { model, now: NOW });
      const sent = JSON.stringify(model.doGenerateCalls[0].prompt);
      expect(sent).toContain("Balboa Island");
      expect(sent).not.toMatch(/marine ave|92662|33\.60|117\.88/i);
    });

    test("has formatted numbers, the findings and no tools", async () => {
      const model = modelReplying({});
      await composeBrief(islandFacts(), research, { model, now: NOW });
      const call = model.doGenerateCalls[0];
      const sent = JSON.stringify(call.prompt);
      for (const part of ["8.1 ft", "6.6 ft", "8.8 ft", "8:26 AM", "592 Superior Ave"]) {
        expect(sent).toContain(part);
      }
      expect(sent).not.toContain("8.139");
      expect(call.tools ?? []).toEqual([]);
      expect(call.providerOptions?.anthropic).toMatchObject({ effort: "low" });
      expect(call.temperature).toBeUndefined();
    });
  });

  describe("summary numbers", () => {
    const template = fallbackBrief(islandFacts(), NOW).summary;

    test.each([
      "Water could reach 9.5 ft.",
      "The tide is predicted to reach 7.0 ft.", // real, but Claude is not given it
      "Water could reach 2 feet above your street.",
      "Expect 7 to 9 ft of water.",
      "Expect a 9.5-foot tide.",
      "Water could be three feet deep.",
      "Water could be half a foot deep.",
      "Water could be 1½ ft deep.",
      "Water could be 30 inches deep.",
      "Water could reach 2.5 meters.",
      "The tide should peak near 9.2 on Thursday.",
      "The highest water is expected Dec 24 at 9:26 AM.",
      "The highest water is expected December 28.",
      "Call 949-555-0100 for help.",
      "Read https://example.com/tides for more.",
    ])("uses the template instead of: %s", async (summary) => {
      expect((await compose({ summary })).summary).toBe(template);
    });

    test.each([
      "Water is expected near 8.1 feet, about 1.5 ft above your street.",
      "An 8.1-foot peak is expected.",
      "The city's worst case adds 22 inches.",
      "The tide peaks Dec 24 in the morning, and again Dec 25.",
      "Call 949-644-3055 about sandbags.",
      "Walk there on foot.",
    ])("keeps: %s", async (summary) => {
      expect((await compose({ summary })).summary).toBe(summary);
    });

    test("keeps Claude's actions when only the summary is wrong", async () => {
      const brief = await compose({ summary: "Water could reach 9.5 ft." });
      expect(brief.actions.map((a) => a.title)).toContain("Do sandbags");
    });
  });

  describe("actions", () => {
    const titles = (brief: Brief) => brief.actions.map((a) => a.title);

    test.each([
      ["an invented height", { detail: "Stack bags 3 ft high." }],
      ["an invented height in the title", { title: "Get ready for 9.5 ft" }],
      ["an invented phone number", { detail: "Call 949-555-0100." }],
      ["only unknown sources", { sourceUrls: ["https://example.com/fake"] }],
    ])("drops an action with %s", async (_name, change) => {
      const bad = action("other", { title: "Bad action", ...change });
      const brief = await compose({ actions: [...FOUR_ACTIONS, bad] });
      expect(titles(brief)).toHaveLength(4);
      expect(JSON.stringify(brief)).not.toMatch(/Bad action|9\.5|555-0100|example\.com/);
    });

    test("removes an unknown source but keeps the action when a real one remains", async () => {
      const mixed = action("sandbags", {
        sourceUrls: ["https://example.com/fake", SANDBAG_PAGE.url],
      });
      const brief = await compose({ actions: [mixed, ...FOUR_ACTIONS.slice(1)] });
      expect(brief.actions.find((a) => a.title === "Do sandbags")?.sources).toEqual([
        SANDBAG_PAGE,
      ]);
    });

    test.each([
      ["in the past", "2026-12-01T17:00:00-08:00", null],
      ["right now", "2026-12-12T12:00:00-08:00", null],
      ["after the king tides", "2026-12-27T00:00:00-08:00", null],
      ["not a full time", "2026-12-21", null],
      ["on the last evening", "2026-12-26T23:59:00-08:00", "2026-12-26T23:59:00-08:00"],
      ["in another time zone", "2026-12-22T01:00:00Z", "2026-12-21T17:00:00-08:00"],
    ])("handles a deadline that is %s", async (_name, deadline, expected) => {
      const brief = await compose({
        actions: [action("travel", { deadline }), ...FOUR_ACTIONS.slice(1)],
      });
      expect(brief.actions.find((a) => a.title === "Do travel")?.deadline).toBe(expected);
    });

    describe("when water first reaches the street on Dec 23", () => {
      // Like 600 E Balboa Blvd: the Dec 23 peak is above the street, the Dec 22 peak is not.
      const facts = factsFor(8.03, "high");
      const deadlineFor = async (topic: string, deadline: string) => {
        const actions = [action(topic, { title: "Checked", deadline }), ...FOUR_ACTIONS];
        const brief = await composeBrief(facts, research, { model: modelReplying({ actions }), now: NOW });
        return brief.actions.find((a) => a.title === "Checked")?.deadline;
      };

      test.each(["sandbags", "seawall", "vehicles", "other"])("moves a late %s deadline to the evening before", async (topic) => {
        expect(await deadlineFor(topic, "2026-12-23T18:00:00-08:00")).toBe("2026-12-22T21:00:00-08:00");
      });

      test("keeps a deadline that is early enough", async () => {
        expect(await deadlineFor("sandbags", "2026-12-22T17:00:00-08:00")).toBe("2026-12-22T17:00:00-08:00");
      });

      test("leaves advice for the tide days alone", async () => {
        expect(await deadlineFor("travel", "2026-12-24T07:00:00-08:00")).toBe("2026-12-24T07:00:00-08:00");
      });

      test("tells Claude when preparation has to be finished", async () => {
        const model = modelReplying({});
        await composeBrief(facts, research, { model, now: NOW });
        expect(JSON.stringify(model.doGenerateCalls[0].prompt)).toContain("Tuesday, Dec 22 at 9:00 PM");
      });
    });

    test("sorts by deadline with open-ended actions last", async () => {
      const brief = await compose({
        actions: [
          action("alerts"),
          action("vehicles", { deadline: "2026-12-21T21:00:00-08:00" }),
          action("sandbags", { deadline: "2026-12-20T17:00:00-08:00" }),
        ],
      });
      expect(titles(brief)).toEqual(["Do sandbags", "Do vehicles", "Do alerts"]);
    });

    test("tops up from the fallback without repeating a topic", async () => {
      const brief = await compose({ actions: [action("sandbags")] });
      const ids = brief.actions.map((a) => a.id);
      expect(brief.actions.length).toBeGreaterThanOrEqual(3);
      expect(ids.filter((id) => id.startsWith("sandbags"))).toHaveLength(1);
      expect(titles(brief)).toContain("Do sandbags");
    });

    test("gives every action its own id and keeps at most 7", async () => {
      const brief = await compose({ actions: Array.from({ length: 9 }, () => action("other")) });
      expect(brief.actions).toHaveLength(7);
      expect(new Set(brief.actions.map((a) => a.id)).size).toBe(7);
    });
  });

  test("lists researched resources first and never repeats a phone number", async () => {
    const { resources } = await compose({});
    expect(resources[0]).toEqual(research.resources[0]);
    const phones = resources.flatMap((r) => r.phone ?? []);
    expect(new Set(phones).size).toBe(phones.length);
  });

  describe("failures", () => {
    const run = (model: MockLanguageModelV3, timeoutMs?: number) =>
      composeBrief(islandFacts(), research, { model, now: NOW, timeoutMs });
    const valid = JSON.stringify({ summary: GOOD_SUMMARY, actions: FOUR_ACTIONS });

    test.each(["content-filter", "length", "error"] as const)(
      "throws when the reply ends with %s, even if it parses",
      async (finish) => {
        await expect(run(modelReplying(valid, finish))).rejects.toThrow();
      },
    );

    test.each(["", "Sorry, I can't help.", '{"summary":"only this"}'])(
      "throws when the output is missing or malformed: %j",
      async (text) => {
        await expect(run(modelReplying(text))).rejects.toThrow();
      },
    );

    test("throws when Claude takes too long", async () => {
      const hanging = new MockLanguageModelV3({
        doGenerate: ({ abortSignal }) =>
          new Promise((_resolve, reject) =>
            abortSignal!.addEventListener("abort", () => reject(abortSignal!.reason)),
          ),
      });
      await expect(run(hanging, 20)).rejects.toThrow();
    });
  });
});
