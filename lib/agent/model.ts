import { anthropic, createAnthropic } from "@ai-sdk/anthropic";
import type { LanguageModel } from "ai";

/**
 * UCI's ZotGPT Gateway, which serves Claude through Portkey and AWS Bedrock.
 * Setup: https://zotgpt.uci.edu/services/gateway/clients/
 */
const ZOTGPT_URL = "https://api.portkey.ai/v1";
const ZOTGPT_DEFAULT_MODEL = "@zotgpt-api-bedrock/us.anthropic.claude-sonnet-5";

/** The Claude model for research and writing: ZotGPT if its key is set, else Anthropic. */
export function claude(): LanguageModel {
  const zotgptKey = process.env.ZOTGPT_API_KEY;
  if (!zotgptKey) return anthropic("claude-sonnet-5-5");

  const zotgpt = createAnthropic({
    baseURL: ZOTGPT_URL,
    // The gateway reads its own header. The SDK only needs this to be set.
    apiKey: "unused",
    headers: { "x-portkey-api-key": zotgptKey },
  });
  return zotgpt(process.env.ZOTGPT_MODEL || ZOTGPT_DEFAULT_MODEL);
}

export const hasClaudeKey = () => !!(process.env.ZOTGPT_API_KEY || process.env.ANTHROPIC_API_KEY);
