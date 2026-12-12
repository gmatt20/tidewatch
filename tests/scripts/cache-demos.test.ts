import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { cacheFilePath, readCachedBriefing } from "@/lib/cache";
import { BriefingError } from "@/lib/errors";
import { mockBriefing } from "@/lib/mock";
import type { Briefing } from "@/lib/types";
import { cacheDemos, DEMO_ADDRESS_LIST, describeResults } from "@/scripts/cache-demos";

const ADDRESS = DEMO_ADDRESS_LIST[0];
const OTHER = DEMO_ADDRESS_LIST[1];

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "cache-demos-"));
});
afterEach(() => rm(dir, { recursive: true }));

const fileFor = (address: string) => cacheFilePath(address, dir)!;
const briefingFor = (address: string, changes: Partial<Briefing> = {}): Briefing => ({
  ...structuredClone(mockBriefing),
  location: { ...mockBriefing.location, input: address },
  degraded: [],
  ...changes,
});
const run = (build: (address: string) => Promise<Briefing>, addresses = [ADDRESS]) =>
  cacheDemos({ addresses, build, fileFor });

test("saves a file the API can serve for every demo address", async () => {
  const results = await run(async (address) => briefingFor(address), [...DEMO_ADDRESS_LIST]);

  expect(results.map((r) => r.saved)).toEqual([true, true, true]);
  for (const address of DEMO_ADDRESS_LIST) {
    const served = await readCachedBriefing(address, dir);
    expect(served).toMatchObject({ cached: true, location: { input: address } });
  }
});

test("refuses a degraded briefing, says what is missing, and keeps the last good file", async () => {
  await writeFile(fileFor(ADDRESS), "last good");

  const [result] = await run(async (a) => briefingFor(a, { degraded: ["research", "offset"] }));

  expect(result).toMatchObject({ saved: false, reason: "missing research, offset" });
  expect(await readFile(fileFor(ADDRESS), "utf8")).toBe("last good");
});

test("refuses a briefing that does not match the schema", async () => {
  const [result] = await run(async (a) => briefingFor(a, { generatedAt: "yesterday" }));

  expect(result.saved).toBe(false);
  expect(await readdir(dir)).toEqual([]);
});

test("still saves the other addresses when one fails", async () => {
  const build = async (address: string) => {
    if (address === ADDRESS) throw new BriefingError("DATA_UNAVAILABLE", "Elevation is down.");
    return briefingFor(address);
  };

  const results = await run(build, [ADDRESS, OTHER]);

  expect(results[0]).toMatchObject({ saved: false, reason: "Elevation is down." });
  expect(results[1].saved).toBe(true);
});

test("lists every cited link once, with the text it has to support", async () => {
  const source = { title: "City page", url: "https://www.newportbeachca.gov/a" };
  const action = { id: "x", title: "Get sandbags", detail: "At the yard.", deadline: null, sources: [source] };
  const resource = { name: "NWS", detail: "Forecasts", url: "https://www.weather.gov/sgx/", phone: null };

  const [result] = await run(async (a) =>
    briefingFor(a, {
      actions: [action, { ...action, id: "y", title: "Check drains", detail: "Look for leaks." }],
      resources: [resource],
    }),
  );

  expect(result.saved && result.links).toEqual([
    { url: source.url, supports: ["Get sandbags: At the yard.", "Check drains: Look for leaks."] },
    { url: resource.url, supports: ["NWS: Forecasts"] },
  ]);
});

test("refuses an address that has no cache file name", async () => {
  const [result] = await cacheDemos({
    addresses: [ADDRESS],
    build: async (a) => briefingFor(a),
    fileFor: () => null,
  });

  expect(result).toMatchObject({ saved: false, reason: "no cache file name for this address" });
});

test("reports the risk level, time and links to check, and why an address was not saved", async () => {
  const build = async (address: string) =>
    briefingFor(address, { degraded: address === OTHER ? ["brief"] : [] });

  const report = describeResults(await run(build, [ADDRESS, OTHER]));

  expect(report).toMatch(/^SAVED {2}123 Marine Ave.* high risk, \d+\.\d s$/m);
  expect(report).toContain(mockBriefing.resources[0].url);
  expect(report).toMatch(/^NOT SAVED {2}600 E Balboa Blvd.* missing brief, \d+\.\d s$/m);
});
