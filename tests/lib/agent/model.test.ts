import { generateText } from "ai";
import { beforeEach, expect, test, vi } from "vitest";
import { claude, hasClaudeKey } from "@/lib/agent/model";

beforeEach(() => {
  vi.stubEnv("ZOTGPT_API_KEY", "");
  vi.stubEnv("ZOTGPT_MODEL", "");
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  vi.stubEnv("ANTHROPIC_BASE_URL", undefined);
});

/** Sends one prompt and returns the request that went out. */
async function sentRequest() {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response("{}", { status: 400 }));
  vi.stubGlobal("fetch", fetch);
  await generateText({ model: claude(), prompt: "hi", maxRetries: 0 }).catch(() => {});
  const [url, init] = fetch.mock.calls[0];
  return {
    url: String(url),
    headers: new Headers(init!.headers),
    model: JSON.parse(String(init!.body)).model,
  };
}

test("uses the ZotGPT Gateway when its key is set, even if an Anthropic key is too", async () => {
  vi.stubEnv("ZOTGPT_API_KEY", "zot-key");
  vi.stubEnv("ANTHROPIC_API_KEY", "anthropic-key");

  const { url, headers, model } = await sentRequest();

  expect(url).toBe("https://api.portkey.ai/v1/messages");
  expect(headers.get("x-portkey-api-key")).toBe("zot-key");
  expect(model).toBe("@zotgpt-api-bedrock/us.anthropic.claude-sonnet-5");
  expect(JSON.stringify([...headers])).not.toContain("anthropic-key");
});

test("ZOTGPT_MODEL picks another gateway model", async () => {
  vi.stubEnv("ZOTGPT_API_KEY", "zot-key");
  vi.stubEnv("ZOTGPT_MODEL", "@zotgpt-api-bedrock/us.anthropic.claude-sonnet-4-6");

  expect((await sentRequest()).model).toBe("@zotgpt-api-bedrock/us.anthropic.claude-sonnet-4-6");
});

test("uses Anthropic directly when there is no ZotGPT key", async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "anthropic-key");

  const { url, headers, model } = await sentRequest();

  expect(url).toBe("https://api.anthropic.com/v1/messages");
  expect(headers.get("x-api-key")).toBe("anthropic-key");
  expect(model).toBe("claude-sonnet-5-5");
});

test.each([
  ["", "", false],
  ["zot-key", "", true],
  ["", "anthropic-key", true],
])("hasClaudeKey with ZotGPT %j and Anthropic %j is %j", (zot, direct, expected) => {
  vi.stubEnv("ZOTGPT_API_KEY", zot);
  vi.stubEnv("ANTHROPIC_API_KEY", direct);
  expect(hasClaudeKey()).toBe(expected);
});
