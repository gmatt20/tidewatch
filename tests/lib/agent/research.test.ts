import { readFileSync } from "node:fs";
import { tavilySearch } from "@tavily/ai-sdk";
import { tool } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";
import { Research, type Neighborhood } from "@/lib/types";

type ResearchModule = typeof import("@/lib/agent/research");
let researchLocal: ResearchModule["researchLocal"];
let ALLOWED_DOMAINS: ResearchModule["ALLOWED_DOMAINS"];
let SEARCH_OPTIONS: ResearchModule["SEARCH_OPTIONS"];

// A fresh module per test, so the 6-hour cache never leaks between tests.
beforeEach(async () => {
  vi.useRealTimers();
  vi.resetModules();
  ({ researchLocal, ALLOWED_DOMAINS, SEARCH_OPTIONS } = await import("@/lib/agent/research"));
});

const NOW = new Date("2026-12-12T11:30:00-08:00");

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`../../fixtures/research/${name}`, import.meta.url), "utf8"));

// Real URLs from the recorded Tavily responses.
const CITY_NEWS = "https://www.newportbeachca.gov/Home/Components/News/News/44996/2720";
const CBS_EMERGENCY = "https://www.cbsnews.com/losangeles/news/newport-beach-local-emergency-king-tides";
const EL_NINO = "https://www.newportbeachca.gov/trending/community-issues/el-ni-o";
const MADE_UP = "https://www.newportbeachca.gov/sandbags-2026";

/** Stand-ins for the Tavily tools that answer from recorded responses. */
function fakeTavily(searchReply = "search-sandbags.json", extractReply = "extract-city-pages.json") {
  const queries: string[] = [];
  const extracted: string[][] = [];
  const search = tool({
    description: "Search the web",
    inputSchema: z.object({ query: z.string() }),
    execute: async ({ query }) => {
      queries.push(query);
      return fixture(searchReply);
    },
  });
  const extract = tool({
    description: "Extract pages",
    inputSchema: z.object({ urls: z.array(z.string()) }),
    execute: async ({ urls }) => {
      extracted.push(urls);
      return fixture(extractReply);
    },
  });
  return { tools: { search, extract }, queries, extracted };
}

type ToolCall = { tool: "search" | "extract"; input: object };
type Finish = "stop" | "tool-calls" | "length" | "content-filter";
type CallOptions = MockLanguageModelV3["doGenerateCalls"][number];
/** One model turn: tool calls, or the final JSON. */
type Turn = { calls: ToolCall[] } | { final: object; finish?: Finish };

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

/** A model that plays the given turns, or decides each turn from the call. */
function scriptedModel(script: Turn[] | ((call: CallOptions, n: number) => Turn)) {
  let n = 0;
  return new MockLanguageModelV3({
    doGenerate: async (call) => {
      const turn = typeof script === "function" ? script(call, n) : script[n];
      n += 1;
      if (!turn) throw new Error("the model was called more times than scripted");
      if ("calls" in turn) {
        return {
          content: turn.calls.map((c, i) => ({
            type: "tool-call" as const,
            toolCallId: `call-${n}-${i}`,
            toolName: c.tool,
            input: JSON.stringify(c.input),
          })),
          finishReason: { unified: "tool-calls", raw: undefined },
          usage,
          warnings: [],
        };
      }
      return {
        content: [{ type: "text", text: JSON.stringify(turn.final) }],
        finishReason: { unified: turn.finish ?? "stop", raw: undefined },
        usage,
        warnings: [],
      };
    },
  });
}

const finding = (sourceUrl: string, change: object = {}) => ({
  topic: "sandbags",
  claim: "Free prefilled sandbags are at the Corporation Yard, 592 Superior Ave.",
  sourceUrl,
  fromEarlierEvent: false,
  eventDate: null,
  ...change,
});
/** Supported by the recorded El Niño page, which is cut off before its sandbag section. */
const TIDE_CLAIM = { topic: "guidance", claim: "Unusually high tides are expected in December 2026." };
const resource = (url: string, change: object = {}) => ({
  name: "Corporation Yard",
  detail: "Free prefilled sandbags",
  url,
  phone: null,
  ...change,
});
const searchThen = (final: object, query = "Newport Beach sandbags"): Turn[] => [
  { calls: [{ tool: "search", input: { query } }] },
  { final },
];

async function run(
  script: Parameters<typeof scriptedModel>[0],
  tavily = fakeTavily(),
  neighborhood: Neighborhood = "Balboa Island",
) {
  const model = scriptedModel(script);
  const research = await researchLocal(neighborhood, NOW, { model, tools: tavily.tools });
  return { research, model };
}

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error("expected researchLocal to fail");
    },
    (error: Error) => error,
  );

describe("researchLocal: sources", () => {
  test("keeps findings whose URLs Tavily returned, with Tavily's titles", async () => {
    const { research } = await run(
      searchThen({
        findings: [finding(CITY_NEWS), finding(CBS_EMERGENCY, { topic: "news", claim: "The city declared a local emergency." })],
        resources: [resource(CITY_NEWS)],
      }),
    );
    expect(Research.parse(research)).toEqual(research);
    expect(research.findings.map((f) => f.sourceUrl)).toEqual([CITY_NEWS, CBS_EMERGENCY]);
    expect(research.resources.map((r) => r.url)).toEqual([CITY_NEWS]);
    expect(research.sources).toEqual([
      { title: "News | City of Newport Beach", url: CITY_NEWS },
      {
        title: expect.stringMatching(/^Newport Beach prepares for potential king tides/),
        url: CBS_EMERGENCY,
      },
    ]);
  });

  test("drops findings and resources whose URLs Tavily did not return", async () => {
    const { research } = await run(
      searchThen({
        findings: [finding(CITY_NEWS), finding(MADE_UP), finding(EL_NINO)],
        resources: [resource(MADE_UP), resource(CITY_NEWS)],
      }),
    );
    // EL_NINO is real, but it came from a different search, not this run's.
    expect(research.findings.map((f) => f.sourceUrl)).toEqual([CITY_NEWS]);
    expect(research.resources.map((r) => r.url)).toEqual([CITY_NEWS]);
    expect(research.sources.map((s) => s.url)).toEqual([CITY_NEWS]);
  });

  test("matches a cited URL despite a missing www or an extra slash, and returns Tavily's form", async () => {
    const { research } = await run(
      searchThen({
        findings: [finding(CITY_NEWS.replace("www.", "") + "/")],
        resources: [],
      }),
    );
    expect(research.findings[0].sourceUrl).toBe(CITY_NEWS);
  });

  test("accepts URLs that came from an extract", async () => {
    const { research } = await run([
      { calls: [{ tool: "extract", input: { urls: [EL_NINO] } }] },
      { final: { findings: [finding(EL_NINO, TIDE_CLAIM)], resources: [] } },
    ]);
    expect(research.sources).toEqual([
      { title: "El Niño and Coastal Flood Preparedness | City of Newport Beach", url: EL_NINO },
    ]);
  });

  test("drops a finding with a street address its own page doesn't have, even if another page does", async () => {
    const page = (url: string, content: string) => ({ url, title: "Page", content });
    const tavily = fakeTavily();
    tavily.tools.search = tool({
      description: "Search the web",
      inputSchema: z.object({ query: z.string() }),
      execute: async () => ({
        results: [
          page(EL_NINO, "Corporation Yard, 592 Superior Ave. Lifeguard Headquarters, 70 Newport Pier."),
          page(CBS_EMERGENCY, "Corporation Yard, 592 Superior Ave. Marina Park, 1600 W. Balboa Blvd."),
        ],
      }),
    });
    const mixed = "Sandbags are at 592 Superior Ave and Marina Park (1600 W. Balboa Blvd.).";
    const right = "Sandbags are at 592 Superior Avenue. Empty ones are at 70 Newport Pier.";

    const { research } = await run(
      searchThen({
        findings: [
          finding(EL_NINO, { claim: mixed }),
          finding(EL_NINO, { claim: right }),
          finding(CBS_EMERGENCY, { claim: mixed.replace("W. Balboa", "West Balboa") }),
        ],
        resources: [],
      }),
      tavily,
    );

    expect(research.findings.map((f) => f.claim)).toEqual([right, mixed.replace("W. Balboa", "West Balboa")]);
  });

  test("drops a result from a site outside the allowed list, even if a tool returned it", async () => {
    const offSite = fixture("search-sandbags.json");
    offSite.results[0].url = "https://example.com/king-tides";
    const tavily = fakeTavily();
    tavily.tools.search = tool({
      description: "Search the web",
      inputSchema: z.object({ query: z.string() }),
      execute: async () => offSite,
    });
    const { research } = await run(
      searchThen({ findings: [finding("https://example.com/king-tides"), finding(CITY_NEWS)], resources: [] }),
      tavily,
    );
    expect(research.findings.map((f) => f.sourceUrl)).toEqual([CITY_NEWS]);
  });
});

describe("researchLocal: Tavily tools", () => {
  test("never extracts a page outside the allowed sites", async () => {
    const tavily = fakeTavily();
    const { research } = await run(
      [
        { calls: [{ tool: "extract", input: { urls: ["https://evil.example.com/page", EL_NINO] } }] },
        { final: { findings: [finding("https://evil.example.com/page"), finding(EL_NINO, TIDE_CLAIM)], resources: [] } },
      ],
      tavily,
    );
    expect(tavily.extracted).toEqual([[EL_NINO]]);
    expect(research.findings.map((f) => f.sourceUrl)).toEqual([EL_NINO]);
  });

  test("skips the extract call when no URL is on an allowed site", async () => {
    const tavily = fakeTavily();
    await run(
      [
        { calls: [{ tool: "extract", input: { urls: ["https://evil.example.com/page"] } }] },
        { calls: [{ tool: "search", input: { query: "Newport Beach sandbags" } }] },
        { final: { findings: [finding(CITY_NEWS)], resources: [] } },
      ],
      tavily,
    );
    expect(tavily.extracted).toEqual([]);
  });

  test("searches only the allowed sites, with advanced depth and 5 results", () => {
    expect([...ALLOWED_DOMAINS].sort()).toEqual(
      [
        "newportbeachca.gov",
        "nbpd.org",
        "weather.gov",
        "noaa.gov",
        "ocalerts.org",
        "ocgov.com",
        "latimes.com",
        "cbsnews.com",
        "abc7.com",
      ].sort(),
    );
    expect(SEARCH_OPTIONS).toMatchObject({
      searchDepth: "advanced",
      maxResults: 5,
      includeDomains: [...ALLOWED_DOMAINS],
    });
  });

  test("the model can't widen the search domains", () => {
    const search = tavilySearch({
      apiKey: "tvly-test",
      ...SEARCH_OPTIONS,
      includeDomains: [...SEARCH_OPTIONS.includeDomains],
    });
    const input = (search.inputSchema as z.ZodType).parse({
      query: "sandbags",
      includeDomains: ["example.com"],
    });
    expect(input).toEqual({ query: "sandbags" });
  });
});

describe("researchLocal: findings", () => {
  test("marks guidance from an earlier event", async () => {
    const { research } = await run(
      searchThen({
        findings: [
          finding(CBS_EMERGENCY, {
            claim: "The Wedge was closed.",
            fromEarlierEvent: true,
            eventDate: "November 2026",
          }),
          finding(CITY_NEWS, { claim: "Sandbags are free.", fromEarlierEvent: true }),
        ],
        resources: [],
      }),
    );
    expect(research.findings.map((f) => f.claim)).toEqual([
      "Earlier event (November 2026): The Wedge was closed.",
      "Earlier event: Sandbags are free.",
    ]);
  });

  test("drops a finding with a phone number no page contained", async () => {
    const { research } = await run(
      searchThen({
        findings: [finding(CITY_NEWS, { claim: "Call 949-555-0100 for sandbags." }), finding(CBS_EMERGENCY)],
        resources: [resource(CITY_NEWS, { phone: "949-555-0100" })],
      }),
    );
    expect(research.findings.map((f) => f.sourceUrl)).toEqual([CBS_EMERGENCY]);
    expect(research.resources[0].phone).toBeNull();
  });

  test("keeps a phone number that a page contained", async () => {
    const { research } = await run(
      searchThen({
        findings: [finding(CITY_NEWS, { claim: "Call (949) 644-3055 for sandbags." })],
        resources: [resource(CITY_NEWS, { phone: "949-644-3055" })],
      }),
      fakeTavily("search-phone.synthetic.json"),
    );
    expect(research.findings).toHaveLength(1);
    expect(research.resources[0].phone).toBe("949-644-3055");
  });
});

describe("researchLocal: privacy and settings", () => {
  test("sends Claude the neighborhood and today's date", async () => {
    const { model } = await run(searchThen({ findings: [finding(CITY_NEWS)], resources: [] }));
    const prompt = JSON.stringify(model.doGenerateCalls[0].prompt);
    expect(prompt).toContain("Balboa Island");
    expect(prompt).toContain("2026-12-12");
  });

  test.each([
    "123 Marine Ave, Newport Beach, CA",
    "123 Marine Ave, Balboa Island",
    "Balboa Island 92662",
    "",
  ])("refuses %j before calling Claude or Tavily", async (notANeighborhood) => {
    const tavily = fakeTavily();
    const model = scriptedModel([]);
    const error = await failure(
      researchLocal(notANeighborhood as Neighborhood, NOW, { model, tools: tavily.tools }),
    );
    expect(error.message).not.toContain("Marine");
    expect(model.doGenerateCalls).toHaveLength(0);
    expect(tavily.queries).toHaveLength(0);
  });

  test("uses low effort, a time limit, and no temperature or forced tool choice", async () => {
    const { model } = await run(searchThen({ findings: [finding(CITY_NEWS)], resources: [] }));
    const call = model.doGenerateCalls[0];
    expect(call.providerOptions?.anthropic).toMatchObject({ effort: "low" });
    expect(call.temperature).toBeUndefined();
    expect(call.toolChoice?.type ?? "auto").toBe("auto");
    expect(call.abortSignal).toBeInstanceOf(AbortSignal);
  });

  test("stops after 8 steps, with no tools offered on the last one", async () => {
    const tavily = fakeTavily();
    const { model, research } = await run((call) =>
      call.tools?.length
        ? { calls: [{ tool: "search", input: { query: "Newport Beach sandbags" } }] }
        : { final: { findings: [finding(CITY_NEWS)], resources: [] } },
      tavily,
    );
    expect(model.doGenerateCalls).toHaveLength(8);
    expect(model.doGenerateCalls[6].tools?.length).toBeGreaterThan(0);
    expect(model.doGenerateCalls[7].tools ?? []).toHaveLength(0);
    expect(research.findings).toHaveLength(1);
  });
});

describe("researchLocal: failure", () => {
  test("throws when Claude doesn't finish", async () => {
    const error = await failure(
      run([
        { calls: [{ tool: "search", input: { query: "Newport Beach sandbags" } }] },
        { final: { findings: [finding(CITY_NEWS)], resources: [] }, finish: "length" },
      ]),
    );
    expect(error.message).toMatch(/length/);
  });

  test("throws when no finding has a source Tavily returned", async () => {
    await failure(run(searchThen({ findings: [finding(MADE_UP)], resources: [] })));
  });

  test("throws when the model fails", async () => {
    const model = new MockLanguageModelV3({
      doGenerate: async () => {
        throw new Error("overloaded");
      },
    });
    await failure(researchLocal("Balboa Island", NOW, { model, tools: fakeTavily().tools }));
  });
});

describe("researchLocal: cache", () => {
  test("reuses a neighborhood's research for 6 hours", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const script = () => searchThen({ findings: [finding(CITY_NEWS)], resources: [] });
    const first = scriptedModel(script());
    const tools = fakeTavily().tools;
    const research = await researchLocal("Balboa Island", NOW, { model: first, tools });

    const second = scriptedModel(script());
    vi.setSystemTime(NOW.getTime() + 6 * 3600_000 - 1);
    expect(await researchLocal("Balboa Island", NOW, { model: second, tools })).toEqual(research);
    expect(second.doGenerateCalls).toHaveLength(0);

    await researchLocal("Corona del Mar", NOW, { model: second, tools });
    expect(second.doGenerateCalls).toHaveLength(2);

    const third = scriptedModel(script());
    vi.setSystemTime(NOW.getTime() + 6 * 3600_000 + 1);
    await researchLocal("Balboa Island", NOW, { model: third, tools });
    expect(third.doGenerateCalls).toHaveLength(2);
  });

  test("doesn't cache a failure", async () => {
    const tools = fakeTavily().tools;
    await failure(
      researchLocal("Balboa Island", NOW, {
        model: scriptedModel(searchThen({ findings: [finding(MADE_UP)], resources: [] })),
        tools,
      }),
    );
    const retry = scriptedModel(searchThen({ findings: [finding(CITY_NEWS)], resources: [] }));
    await researchLocal("Balboa Island", NOW, { model: retry, tools });
    expect(retry.doGenerateCalls).toHaveLength(2);
  });
});
