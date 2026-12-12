import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { vi } from "vitest";

const FIXTURES = fileURLToPath(new URL("../../fixtures/tides/", import.meta.url));

export const fixture = (name: string): string => readFileSync(FIXTURES + name, "utf8");

/** What one request kind answers with: a fixture body, a status code, or a thrown error. */
export type Reply = string | number | Error;

export interface TideReplies {
  datums?: Reply;
  kingTide6min?: Reply;
  kingTideHilo?: Reply;
  pastWeekHilo?: Reply;
  gauge?: Reply;
}

const DEFAULTS: Required<TideReplies> = {
  datums: fixture("datums.json"),
  kingTide6min: fixture("predictions-6min-dec22-26.json"),
  kingTideHilo: fixture("predictions-hilo-dec22-26.json"),
  pastWeekHilo: fixture("predictions-hilo-dec05-11.json"),
  gauge: fixture("bybc1-dec05-11.csv"),
};

function kindOf(url: URL): keyof TideReplies {
  if (url.host === "mesonet.agron.iastate.edu") return "gauge";
  if (url.pathname.includes("/mdapi/")) return "datums";
  const begin = url.searchParams.get("begin_date");
  const interval = url.searchParams.get("interval");
  if (begin === "20261222" && interval === "6") return "kingTide6min";
  if (begin === "20261222" && interval === "hilo") return "kingTideHilo";
  if (interval === "hilo") return "pastWeekHilo";
  throw new Error(`No fixture for ${url.pathname}?${url.searchParams}`);
}

/**
 * Stubs `fetch` with the recorded NOAA and BYBC1 responses. Override any kind
 * to simulate a failure. Returns every requested URL, by kind.
 */
export function stubTideFetch(overrides: TideReplies = {}) {
  const replies = { ...DEFAULTS, ...overrides };
  const calls: Record<keyof TideReplies, URL[]> = {
    datums: [],
    kingTide6min: [],
    kingTideHilo: [],
    pastWeekHilo: [],
    gauge: [],
  };
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input);
    const kind = kindOf(url);
    calls[kind].push(url);
    const reply = replies[kind];
    if (reply instanceof Error) throw reply;
    if (typeof reply === "number") return new Response("", { status: reply });
    return new Response(reply);
  });
  return calls;
}

/** Freezes only the clock, so request timeouts and retries still run. */
export function setNow(iso: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
}

/** Dec 12, 2026, 11:00 AM PST: the morning the fixtures were recorded. */
export const RECORDED_AT = "2026-12-12T19:00:00Z";
