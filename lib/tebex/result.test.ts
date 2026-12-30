import { beforeEach, describe, expect, it, vi } from "vitest";

import { addToBasketAction } from "@/lib/store/actions";
import { cookieJar } from "@/test/cookies";
import { empty, json, stubTebex } from "@/test/tebex";

import { TebexApiError, TebexUnreachableError } from "./errors";
import { addBasketPackage } from "./mutations";
import { getWebstore } from "./queries";

/** Never answers; only the request's own signal can end it. */
const hang = (signal: AbortSignal | null) =>
  new Promise<Response>((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason)));

function shortenTimeout() {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  return vi.spyOn(AbortSignal, "timeout").mockImplementation(() => timeout(20));
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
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

  it("gives up after ten seconds", async () => {
    const timeout = shortenTimeout();
    stubTebex((_, signal) => hang(signal));
    const result = await getWebstore();
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(result).toHaveProperty("error", expect.any(TebexUnreachableError));
    expect(result).toMatchObject({ error: { message: "Tebex took too long to respond." } });
  });

  it("passes on what Next.js throws to control rendering", async () => {
    const signal = Object.assign(new Error("redirect"), { digest: "NEXT_REDIRECT;replace;/;307;" });
    stubTebex(() => { throw signal; });
    await expect(getWebstore()).rejects.toBe(signal);
  });
});

describe("a change that gets no answer", () => {
  it("is sent only once", async () => {
    shortenTimeout();
    const calls = stubTebex((_, signal) => hang(signal));
    expect(await addBasketPackage("abc", "1", 1)).toMatchObject({ ok: false });
    expect(calls).toHaveLength(1);
  });

  it("sends the customer to the basket, because the item may have been added", async () => {
    shortenTimeout();
    cookieJar.set("tebex_basket_ident", "abc");
    const calls = stubTebex(({ method }, signal) =>
      method === "GET" ? json({ ident: "abc", complete: false }) : hang(signal)
    );
    const form = new FormData();
    form.set("package_id", "1");
    expect(await addToBasketAction({ status: "idle" }, form)).toEqual({
      status: "error",
      message: "Tebex took too long to respond. Check your basket before trying again.",
    });
    expect(calls.map((call) => call.method)).toEqual(["GET", "POST"]);
  });
});
