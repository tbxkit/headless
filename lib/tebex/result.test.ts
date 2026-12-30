import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { addToBasketAction } from "@/lib/store/actions";
import { cookieJar } from "@/test/cookies";
import { empty, json, stubTebex } from "@/test/tebex";

import { TebexApiError, TebexUnreachableError } from "./errors";
import { addBasketPackage } from "./mutations";
import { getWebstore } from "./queries";

/** Never answers and ignores the abort signal, which can get lost in Next.js. */
const hang = () => new Promise<Response>(() => {});

/** Sends the headers and the start of the body, then nothing more. */
const stall = () =>
  new Response(new ReadableStream({ start: (stream) => stream.enqueue(new TextEncoder().encode('{"data":')) }));

/** Runs `request` to its end, and checks that it takes the full ten seconds. */
async function untilTimeout<T>(request: Promise<T>): Promise<T> {
  let done = false;
  void request.finally(() => (done = true));
  await vi.advanceTimersByTimeAsync(9_999);
  expect(done).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  return request;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a Tebex query", () => {
  it("returns the data", async () => {
    stubTebex(() => json({ name: "Store" }));
    expect(await getWebstore()).toEqual({ ok: true, data: { data: { name: "Store" } } });
  });

  it("returns an API error with its details", async () => {
    stubTebex(() => Response.json({ title: "Nope", detail: "Because" }, { status: 422 }));
    const result = await getWebstore();
    expect(result).toMatchObject({ ok: false, error: { message: "Nope", detail: "Because", status: 422 } });
    expect(result).toHaveProperty("error", expect.any(TebexApiError));
  });

  it("treats a failed response without a body as an error", async () => {
    stubTebex(() => empty(502));
    expect(await getWebstore()).toMatchObject({ ok: false, error: { status: 502 } });
  });

  it.each([
    ["the network fails", () => { throw new TypeError("fetch failed"); }],
    ["the reply isn't JSON", () => new Response("<html>maintenance</html>")],
  ])("returns an error when %s", async (_, reply) => {
    stubTebex(reply);
    expect(await getWebstore()).toHaveProperty("error", expect.any(TebexUnreachableError));
  });

  it.each([
    ["there is no answer", hang],
    ["the body stalls", stall],
  ])("gives up after ten seconds when %s", async (_, reply) => {
    stubTebex(reply);
    const result = await untilTimeout(getWebstore());
    expect(result).toHaveProperty("error", expect.any(TebexUnreachableError));
    expect(result).toMatchObject({ error: { message: "Tebex took too long to respond." } });
  });

  it("aborts the request and leaves no timer behind", async () => {
    let signal: AbortSignal | null = null;
    stubTebex((_, requestSignal) => {
      signal = requestSignal;
      return hang();
    });
    await untilTimeout(getWebstore());
    expect(signal).toHaveProperty("aborted", true);

    stubTebex(() => json({}));
    await getWebstore();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("passes on what Next.js throws to control rendering", async () => {
    const signal = Object.assign(new Error("redirect"), { digest: "NEXT_REDIRECT;replace;/;307;" });
    stubTebex(() => { throw signal; });
    await expect(getWebstore()).rejects.toBe(signal);
  });
});

describe("a change that gets no answer", () => {
  it("is sent only once", async () => {
    const calls = stubTebex(hang);
    expect(await untilTimeout(addBasketPackage("abc", "1", 1))).toMatchObject({ ok: false });
    expect(calls).toHaveLength(1);
  });

  it("sends the customer to the basket, because the item may have been added", async () => {
    cookieJar.set("tebex_basket_ident", "abc");
    const calls = stubTebex(({ method }) =>
      method === "GET" ? json({ ident: "abc", complete: false }) : hang()
    );
    const form = new FormData();
    form.set("package_id", "1");
    expect(await untilTimeout(addToBasketAction({ status: "idle" }, form))).toEqual({
      status: "error",
      message: "Tebex took too long to respond. Check your basket before trying again.",
    });
    expect(calls.map((call) => call.method)).toEqual(["GET", "POST"]);
  });
});
