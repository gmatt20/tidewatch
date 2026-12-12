/**
 * Pre-built demo briefings in `data/cache/{slug}.json`, so the demo never
 * depends on a live API call.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Briefing } from "./types";

const MAX_SLUG_LENGTH = 100;

/** Where cached briefings live. Resolved per call so tests can move it. */
export const defaultCacheDir = () => path.join(process.cwd(), "data", "cache");

/**
 * The cache file name for an address: lowercase letters and digits joined by
 * single dashes, so it can never name another folder. null if nothing is left.
 */
export function cacheSlug(address: string): string | null {
  const slug = address
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^-+|-+$/g, "");
  return slug || null;
}

/** Where the cached briefing for an address lives: `{dir}/{slug}.json`, or null if there is no slug. */
export function cacheFilePath(address: string, dir = defaultCacheDir()): string | null {
  const slug = cacheSlug(address);
  if (!slug) return null;
  // Ignored by Turbopack, or it bundles the whole project. data/cache is added to
  // outputFileTracingIncludes when deploying (issue #8).
  const root = path.resolve(/* turbopackIgnore: true */ dir);
  const file = path.resolve(root, `${slug}.json`);
  // The slug can't hold a separator or a dot, but check anyway.
  return path.dirname(file) === root ? file : null;
}

/** The cached briefing for an address, marked `cached: true`, or null if there is no usable one. */
export async function readCachedBriefing(address: string, dir = defaultCacheDir()): Promise<Briefing | null> {
  const file = cacheFilePath(address, dir);
  if (!file) return null;

  let body: unknown;
  try {
    body = JSON.parse(await readFile(/* turbopackIgnore: true */ file, "utf8"));
  } catch {
    return null;
  }
  const parsed = Briefing.safeParse(body);
  return parsed.success ? { ...parsed.data, cached: true } : null;
}
