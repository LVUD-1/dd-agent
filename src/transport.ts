/**
 * Minimal JSON-over-HTTP transport with timeout and polite retry.
 * Used for the GeckoTerminal public API (no key). The CoinGecko API itself
 * is called through the official SDK when a key is configured.
 */

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, url: string) {
    super(`HTTP ${status} for ${url}`);
    this.status = status;
  }
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export interface FetchJsonOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxAttempts?: number;
}

export async function fetchJson(
  url: string,
  opts: FetchJsonOptions = {},
): Promise<unknown> {
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const maxAttempts = opts.maxAttempts ?? 4;
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { accept: 'application/json', ...(opts.headers ?? {}) },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get('retry-after'));
        const backoff = Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : Math.min(1000 * 2 ** (attempt - 1), 8000);
        lastError = new HttpError(res.status, url);
        if (attempt < maxAttempts) {
          await sleep(backoff);
          continue;
        }
        throw lastError;
      }
      if (!res.ok) throw new HttpError(res.status, url);
      return (await res.json()) as unknown;
    } catch (err) {
      lastError = err;
      if (err instanceof HttpError && err.status < 500 && err.status !== 429) {
        throw err;
      }
      if (attempt < maxAttempts) {
        await sleep(Math.min(1000 * 2 ** (attempt - 1), 8000));
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
