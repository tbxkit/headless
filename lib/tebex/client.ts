import "server-only";

import {
  createTebexBasketClient,
  createTebexClient,
  type TebexBasketClient,
  type TebexClient,
} from "tebex-headless";

const storeToken = process.env.TEBEX_STORE_TOKEN;

/** Covers the whole exchange, including reading the body. Tebex normally answers
 * well within a second; this is for when it doesn't answer at all. */
const TIMEOUT_MS = 10_000;

/** Never retries: a mutation that timed out may still have been carried out. */
async function fetchWithTimeout(request: Request, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The signal alone isn't enough: Next.js copies the request, and Node.js can
  // garbage-collect the copied signal, after which an abort never arrives.
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new DOMException("No full reply within the time limit.", "TimeoutError");
      reject(error);
      controller.abort(error);
    }, TIMEOUT_MS);
  });
  const exchange = async () => {
    const response = await fetch(request, { ...init, signal: controller.signal });
    const body = await response.arrayBuffer();
    // A 204 may not have a body, not even an empty one.
    return new Response(body.byteLength > 0 ? body : null, response);
  };
  try {
    return await Promise.race([exchange(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

let client: TebexClient | null = null;
let basketClient: TebexBasketClient | null = null;

/**
 * Lazily-constructed singleton. Returns `null` when `TEBEX_STORE_TOKEN` is
 * unset so pages can render a "not configured" state instead of crashing.
 */
export function getTebexClient(): TebexClient | null {
  if (!storeToken) return null;
  if (!client) {
    client = createTebexClient(storeToken, { fetch: fetchWithTimeout });
  }
  return client;
}

/**
 * Client scoped to the token-less `/api/baskets` server used by the
 * `Baskets`-tagged operations (add/remove/update basket packages).
 */
export function getTebexBasketClient(): TebexBasketClient {
  if (!basketClient) {
    basketClient = createTebexBasketClient({ fetch: fetchWithTimeout });
  }
  return basketClient;
}
