import { describe, expect, test, vi } from "vitest";
import { fetchJson, fetchText, HttpError } from "@/lib/http";

const URL_WITH_ADDRESS = "https://geo.example.gov/find?address=123%20Marine%20Ave";

/** Replaces `fetch` with a queue of results and records each call. */
function stubFetch(...results: (Response | Error)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = results.shift();
    if (!next) throw new Error("fetch was called more times than expected");
    if (next instanceof Error) throw next;
    return next;
  });
  return calls;
}

/** A server that never answers, but stops when the request is aborted. */
function stubHangingFetch() {
  let calls = 0;
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    calls += 1;
    return new Promise((_resolve, reject) => {
      const signal = init.signal!;
      if (signal.aborted) return reject(signal.reason);
      signal.addEventListener("abort", () => reject(signal.reason));
    });
  });
  return () => calls;
}

const failure = (promise: Promise<unknown>): Promise<Error> =>
  promise.then(
    () => {
      throw new Error("expected the request to fail");
    },
    (error: Error) => error,
  );

describe("fetchJson and fetchText", () => {
  test("fetchJson returns the parsed body", async () => {
    stubFetch(Response.json({ ok: 1 }));
    expect(await fetchJson(URL_WITH_ADDRESS)).toEqual({ ok: 1 });
  });

  test("fetchText returns the raw body", async () => {
    stubFetch(new Response("a,b\n1,2"));
    expect(await fetchText(URL_WITH_ADDRESS)).toBe("a,b\n1,2");
  });

  test("retries once after a 5xx", async () => {
    const calls = stubFetch(new Response("", { status: 503 }), Response.json({ ok: 1 }));
    expect(await fetchJson(URL_WITH_ADDRESS)).toEqual({ ok: 1 });
    expect(calls).toHaveLength(2);
  });

  test("retries once after a network error", async () => {
    const calls = stubFetch(new TypeError("fetch failed"), Response.json({ ok: 1 }));
    expect(await fetchJson(URL_WITH_ADDRESS)).toEqual({ ok: 1 });
    expect(calls).toHaveLength(2);
  });

  test("gives up after the second failure and reports the status", async () => {
    const calls = stubFetch(
      new Response("", { status: 503 }),
      new Response("", { status: 502 }),
    );
    const error = await failure(fetchJson(URL_WITH_ADDRESS));
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(502);
    expect(calls).toHaveLength(2);
  });

  test("does not retry a 4xx", async () => {
    const calls = stubFetch(new Response("", { status: 404 }));
    const error = await failure(fetchJson(URL_WITH_ADDRESS));
    expect((error as HttpError).status).toBe(404);
    expect(calls).toHaveLength(1);
  });

  test("times out without retrying", async () => {
    const calls = stubHangingFetch();
    const error = await failure(fetchJson(URL_WITH_ADDRESS, { timeoutMs: 20 }));
    expect(error).toBeInstanceOf(HttpError);
    expect(error.message).toMatch(/timed out/);
    expect(calls()).toBe(1);
  });

  test("stops without retrying when the caller aborts", async () => {
    const calls = stubHangingFetch();
    const controller = new AbortController();
    const result = failure(fetchJson(URL_WITH_ADDRESS, { signal: controller.signal }));
    controller.abort();
    expect(await result).toBeInstanceOf(HttpError);
    expect(calls()).toBe(1);
  });

  test("rejects a body that is not JSON", async () => {
    stubFetch(new Response("<html>123 Marine Ave</html>"));
    const error = await failure(fetchJson(URL_WITH_ADDRESS));
    expect(error).toBeInstanceOf(HttpError);
    expect(error.message).toMatch(/not valid JSON/);
  });

  test.each([
    ["a status error", () => stubFetch(new Response("", { status: 404 }))],
    ["invalid JSON", () => stubFetch(new Response("123 Marine Ave"))],
    [
      "a network error",
      () => {
        const leak = () => new TypeError(`failed: ${URL_WITH_ADDRESS}`);
        stubFetch(leak(), leak());
      },
    ],
  ])("names the host but never the address after %s", async (_name, arrange) => {
    arrange();
    const error = await failure(fetchJson(URL_WITH_ADDRESS));
    const printed = `${error.stack} ${JSON.stringify(error)} ${String(error.cause)}`;
    expect(error.message).toContain("geo.example.gov");
    expect(printed).not.toContain("Marine");
  });

  test("sends HTTP_USER_AGENT when it is set", async () => {
    vi.stubEnv("HTTP_USER_AGENT", "my-app/1.0");
    const calls = stubFetch(Response.json({}));
    await fetchJson(URL_WITH_ADDRESS);
    expect(new Headers(calls[0].init.headers).get("user-agent")).toBe("my-app/1.0");
  });

  test("sends a generic User-Agent by default", async () => {
    vi.stubEnv("HTTP_USER_AGENT", "");
    const calls = stubFetch(Response.json({}));
    await fetchJson(URL_WITH_ADDRESS);
    expect(new Headers(calls[0].init.headers).get("user-agent")).toBeTruthy();
  });
});
