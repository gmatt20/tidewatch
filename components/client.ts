import { mockBriefing } from "@/lib/mock";
import { Briefing } from "@/lib/types";

export type BriefingResult =
  | { ok: true; briefing: Briefing; mock: boolean }
  | { ok: false; code: string; message: string };

const GENERIC_ERROR = "Something went wrong building your briefing. Please try again.";

/**
 * Calls the briefing API. Falls back to the MOCK briefing when the API isn't
 * built yet (501) or when `mock` is set, so the UI works before the backend.
 */
export async function fetchBriefing(
  address: string,
  { cached = false, mock = false }: { cached?: boolean; mock?: boolean } = {},
): Promise<BriefingResult> {
  if (mock) return { ok: true, briefing: mockBriefing, mock: true };

  let res: Response;
  try {
    res = await fetch(`/api/briefing${cached ? "?cached=1" : ""}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address }),
    });
  } catch {
    return {
      ok: false,
      code: "NETWORK",
      message: "We couldn't reach TideWatch. Check your connection and try again.",
    };
  }

  if (res.status === 501) return { ok: true, briefing: mockBriefing, mock: true };

  const body: unknown = await res.json().catch(() => null);

  if (!res.ok) {
    const error = (body as { error?: { code?: unknown; message?: unknown } } | null)?.error;
    return {
      ok: false,
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
      message: typeof error?.message === "string" ? error.message : GENERIC_ERROR,
    };
  }

  const parsed = Briefing.safeParse(body);
  if (!parsed.success) return { ok: false, code: "BAD_RESPONSE", message: GENERIC_ERROR };
  return { ok: true, briefing: parsed.data, mock: false };
}
