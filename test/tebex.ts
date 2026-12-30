import { vi } from "vitest";

export interface TebexCall {
  method: string;
  path: string;
}

type Reply = (call: TebexCall, signal: AbortSignal | null) => Response | Promise<Response>;

/** Replaces `fetch`, so no test can reach the real API. Returns the calls made. */
export function stubTebex(reply: Reply): TebexCall[] {
  const calls: TebexCall[] = [];
  vi.stubGlobal("fetch", async (input: Request, init?: RequestInit) => {
    const call = { method: input.method, path: new URL(input.url).pathname };
    calls.push(call);
    return reply(call, init?.signal ?? null);
  });
  return calls;
}

export const json = (data: unknown, status = 200) => Response.json({ data }, { status });

/** A failed response without a body, as a gateway sends during an outage. */
export const empty = (status: number) =>
  new Response(null, { status, headers: { "content-length": "0" } });
