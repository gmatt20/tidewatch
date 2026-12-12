/**
 * `npm run cache:demos` builds the demo briefings live and saves them in
 * data/cache. Run it again on the morning of the demo.
 */
import { mkdir, rename, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { cacheFilePath } from "@/lib/cache";
import { Briefing } from "@/lib/types";

/** Must match the addresses the UI's demo chips send, or the cache is never used. */
export const DEMO_ADDRESSES: readonly string[] = [
  "123 Marine Ave, Newport Beach, CA 92662",
  "600 E Balboa Blvd, Newport Beach, CA 92661",
  "2900 Ocean Blvd, Corona del Mar, CA 92625",
];

/** A cited page and the text it has to back up, for checking by hand. */
interface CitedLink {
  url: string;
  supports: string[];
}

type Result = { address: string; ms: number } & (
  | { saved: true; briefing: Briefing; links: CitedLink[] }
  | { saved: false; reason: string }
);

interface Options {
  addresses: readonly string[];
  build: (address: string) => Promise<Briefing>;
  /** null when the address leaves no usable file name. */
  fileFor: (address: string) => string | null;
}

/**
 * Builds and saves a briefing per address, one at a time. A failed or degraded
 * briefing is not saved, so the last good file stays in place.
 */
export async function cacheDemos({ addresses, build, fileFor }: Options): Promise<Result[]> {
  const results: Result[] = [];
  for (const address of addresses) {
    const started = Date.now();
    try {
      const file = fileFor(address);
      if (!file) throw new Error("no cache file name for this address");
      const briefing = Briefing.parse(await build(address));
      const ms = Date.now() - started;
      if (briefing.degraded.length > 0) {
        results.push({ address, ms, saved: false, reason: `missing ${briefing.degraded.join(", ")}` });
        continue;
      }
      await save(file, briefing);
      results.push({ address, ms, saved: true, briefing, links: citedLinks(briefing) });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      results.push({ address, ms: Date.now() - started, saved: false, reason });
    }
  }
  return results;
}

/** Writes beside the target, then renames, so a crash can't leave half a file. */
async function save(file: string, briefing: Briefing) {
  await mkdir(dirname(file), { recursive: true });
  const draft = `${file}.tmp`;
  await writeFile(draft, `${JSON.stringify(briefing, null, 2)}\n`);
  await rename(draft, file);
}

function citedLinks({ actions, resources }: Briefing): CitedLink[] {
  const supports = new Map<string, string[]>();
  const cite = (url: string, text: string) => supports.set(url, [...(supports.get(url) ?? []), text]);
  for (const { title, detail, sources } of actions) {
    for (const { url } of sources) cite(url, `${title}: ${detail}`);
  }
  for (const { name, detail, url } of resources) cite(url, `${name}: ${detail}`);
  return [...supports].map(([url, texts]) => ({ url, supports: texts }));
}

/** A summary for the terminal, with each cited link and the text to check it against. */
export function describeResults(results: Result[]): string {
  return results
    .map((result) => {
      const seconds = `${(result.ms / 1000).toFixed(1)} s`;
      if (!result.saved) return `NOT SAVED  ${result.address}: ${result.reason}, ${seconds}`;
      const links = result.links.map(({ url, supports }) =>
        [`  ${url}`, ...supports.map((text) => `    - ${text}`)].join("\n"),
      );
      return [`SAVED  ${result.address}: ${result.briefing.risk.level} risk, ${seconds}`, ...links].join("\n");
    })
    .join("\n\n");
}

/**
 * tsx loads this project as CommonJS, but `@tavily/ai-sdk` only exports an
 * `import` build. Resolve that one package the ES module way.
 */
function allowTavilyImport() {
  registerHooks({
    resolve: (specifier, context, nextResolve) =>
      nextResolve(
        specifier,
        specifier === "@tavily/ai-sdk" ? { ...context, conditions: ["node", "import"] } : context,
      ),
  });
}

async function main() {
  allowTavilyImport();
  // Loaded here, not at the top, so the hook is in place first.
  const { buildBriefing } = await import("@/lib/briefing");
  const results = await cacheDemos({
    addresses: DEMO_ADDRESSES,
    build: buildBriefing,
    fileFor: (address) => cacheFilePath(address),
  });
  console.log(`\n${describeResults(results)}`);
  if (results.some(({ saved }) => !saved)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
