/**
 * POST { address } returns a Briefing.
 * POST ?cached=1 serves a pre-built briefing from data/cache when there is one.
 * Errors are `{ error: { code, message } }`. This file only handles the request
 * and response: the work is in lib/briefing.ts.
 */
import { buildBriefing, checkAddress } from "@/lib/briefing";
import { readCachedBriefing } from "@/lib/cache";
import { BriefingError } from "@/lib/errors";
import { isDefaultRange, parseRange, type DateRange } from "@/lib/range";

export const runtime = "nodejs";
export const maxDuration = 120;

const UNEXPECTED = new BriefingError(
  "DATA_UNAVAILABLE",
  "Something went wrong while building your briefing. Try again shortly.",
);

const NEED_ADDRESS = 'Send JSON with an "address" string.';

function errorResponse({ code, message, status }: BriefingError) {
  return Response.json({ error: { code, message } }, { status });
}

/**
 * The `address` (and optional `start`/`end` YYYY-MM-DD tide window) of a JSON
 * body. Throws BAD_REQUEST for anything else.
 */
async function readRequest(request: Request): Promise<{ address: string; range: DateRange }> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new BriefingError("BAD_REQUEST", NEED_ADDRESS);
  }
  const fields = body as { address?: unknown; start?: unknown; end?: unknown } | null;
  const address = fields?.address;
  if (typeof address !== "string" || Array.isArray(body)) {
    throw new BriefingError("BAD_REQUEST", NEED_ADDRESS);
  }
  return { address: checkAddress(address), range: parseRange(fields?.start, fields?.end) };
}

export async function POST(request: Request) {
  try {
    const { address, range } = await readRequest(request);
    // Cached briefings were built for the default window only.
    if (new URL(request.url).searchParams.get("cached") === "1" && isDefaultRange(range)) {
      const cached = await readCachedBriefing(address);
      if (cached) {
        console.info("[briefing] served from cache");
        return Response.json(cached);
      }
      console.info("[briefing] no cached briefing, running live");
    }
    return Response.json(await buildBriefing(address, range));
  } catch (error) {
    if (error instanceof BriefingError) return errorResponse(error);
    // Log only the class: messages from zod or a library can hold the address.
    console.error(`[briefing] unexpected ${error instanceof Error ? error.name : "error"}`);
    return errorResponse(UNEXPECTED);
  }
}
