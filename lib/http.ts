const DEFAULT_TIMEOUT_MS = 10_000;
const RETRY_DELAY_MS = 250;
const DEFAULT_USER_AGENT = "tide-briefing/0.1";

/**
 * A failed request. The message names only the host: URLs can carry a street
 * address, so neither the URL nor the original error is attached.
 */
export class HttpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export interface FetchOptions {
  /** Limit for the whole request, including the retry. Defaults to 10 seconds. */
  timeoutMs?: number;
  headers?: Record<string, string>;
  /** Lets the caller cancel, for example when another source answered first. */
  signal?: AbortSignal;
}

/** Gets a URL as text. Retries once after a network error or a 5xx. */
export async function fetchText(url: string, options: FetchOptions = {}): Promise<string> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, headers, signal: callerSignal } = options;
  const { host } = new URL(url);
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = callerSignal ? AbortSignal.any([timeout, callerSignal]) : timeout;
  const userAgent = process.env.HTTP_USER_AGENT || DEFAULT_USER_AGENT;

  const attempt = async (): Promise<string> => {
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": userAgent, ...headers },
        signal,
      });
      if (response.ok) return await response.text();
      throw new HttpError(`${host} returned HTTP ${response.status}`, response.status);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      if (callerSignal?.aborted) throw new HttpError(`Request to ${host} was cancelled`);
      if (timeout.aborted) throw new HttpError(`${host} timed out after ${timeoutMs} ms`);
      throw new HttpError(`Could not reach ${host}`);
    }
  };

  try {
    return await attempt();
  } catch (error) {
    const clientError = error instanceof HttpError && error.status && error.status < 500;
    if (signal.aborted || clientError) throw error;
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return attempt();
  }
}

/** Gets a URL as JSON. The result is `unknown`: validate it before using it. */
export async function fetchJson(url: string, options?: FetchOptions): Promise<unknown> {
  const body = await fetchText(url, options);
  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(`${new URL(url).host} returned a body that is not valid JSON`);
  }
}
