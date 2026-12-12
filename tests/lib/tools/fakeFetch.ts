import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { vi } from "vitest";

const FIXTURES = fileURLToPath(new URL("../../fixtures/", import.meta.url));

export function fixture(path: string): string {
  return readFileSync(join(FIXTURES, path), "utf8");
}

export type Reply = { body: string; status?: number } | "hang" | "network-error";
export type Route = (url: URL) => Reply | undefined;

/**
 * Replace global fetch with one that answers from recorded fixtures.
 * Each route gets the request URL and returns a reply, or undefined to pass.
 * Unrouted requests fail the test, so nothing reaches the network.
 */
export function stubFetch(...routes: Route[]) {
  const calls: URL[] = [];
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    calls.push(url);
    const reply = routes.map((r) => r(url)).find((r) => r !== undefined);
    if (reply === undefined) throw new Error(`unexpected request to ${url.host}${url.pathname}`);
    if (reply === "network-error") throw new TypeError("fetch failed");
    if (reply === "hang") {
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason ?? new Error("aborted")));
      });
    }
    return new Response(reply.body, { status: reply.status ?? 200 });
  });
  vi.stubGlobal("fetch", fn);
  return { calls, fn };
}

export const host = (name: string, reply: Reply): Route => (url) => (url.host === name ? reply : undefined);
