import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { cacheFilePath, cacheSlug, readCachedBriefing } from "@/lib/cache";
import { mockBriefing } from "@/lib/mock";

describe("cacheSlug", () => {
  test("turns an address into lowercase words joined by dashes", () => {
    expect(cacheSlug("123 Marine Ave, Newport Beach, CA")).toBe("123-marine-ave-newport-beach-ca");
  });

  test("gives the same slug for the same address typed differently", () => {
    expect(cacheSlug("  123  MARINE ave.,Newport Beach CA ")).toBe(cacheSlug("123 Marine Ave, Newport Beach, CA"));
  });

  test.each(["../../etc/passwd", "..\\..\\secrets", "/etc/passwd", "a/../../b", "%2e%2e%2fpasswd", "x\u0000y"])(
    "keeps only letters, digits and dashes in %j",
    (address) => {
      const slug = cacheSlug(address);
      expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    },
  );

  test.each(["", "   ", "../..", "...///"])("returns null when nothing usable is left in %j", (address) => {
    expect(cacheSlug(address)).toBeNull();
  });

  test("caps the length", () => {
    expect(cacheSlug("a ".repeat(200))!.length).toBeLessThanOrEqual(100);
  });
});

describe("cacheFilePath", () => {
  test("is {slug}.json inside the cache folder", () => {
    expect(cacheFilePath("123 Marine Ave, Newport Beach, CA 92662", "/srv/cache")).toBe(
      path.resolve("/srv/cache/123-marine-ave-newport-beach-ca-92662.json"),
    );
  });

  test("defaults to data/cache under the working folder", () => {
    expect(cacheFilePath("600 E Balboa Blvd")).toBe(path.join(process.cwd(), "data", "cache", "600-e-balboa-blvd.json"));
  });

  test("is null when the address leaves no slug", () => {
    expect(cacheFilePath("../..", "/srv/cache")).toBeNull();
  });
});

describe("readCachedBriefing", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "tidewatch-cache-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const save = (slug: string, body: unknown) =>
    writeFile(path.join(dir, `${slug}.json`), typeof body === "string" ? body : JSON.stringify(body));

  test("returns the saved briefing marked as cached", async () => {
    await save("123-marine-ave-newport-beach-ca", { ...mockBriefing, cached: false });
    const briefing = await readCachedBriefing("123 Marine Ave, Newport Beach, CA", dir);
    expect(briefing).toEqual({ ...mockBriefing, cached: true });
  });

  test("returns null when there is no file for the address", async () => {
    expect(await readCachedBriefing("1 Nowhere St", dir)).toBeNull();
  });

  test("returns null when the file is not valid JSON", async () => {
    await save("bad", "{ not json");
    expect(await readCachedBriefing("bad", dir)).toBeNull();
  });

  test("returns null when the file does not match the Briefing schema", async () => {
    await save("old", { ...mockBriefing, risk: { level: "extreme" } });
    expect(await readCachedBriefing("old", dir)).toBeNull();
  });

  test("never reads outside the cache folder", async () => {
    const outside = path.join(dir, "secret.json");
    await writeFile(outside, JSON.stringify(mockBriefing));
    const inner = path.join(dir, "cache");
    await mkdir(inner);
    expect(await readCachedBriefing("../secret", inner)).toBeNull();
  });
});
