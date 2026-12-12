import { beforeEach, vi } from "vitest";

// Unit tests must not reach the network. A test that needs a response stubs
// `fetch` itself with a recorded one.
beforeEach(() => {
  vi.stubGlobal("fetch", async () => {
    throw new Error("Network access is blocked in unit tests. Stub fetch with a fixture.");
  });
});
