import { beforeEach, describe, expect, it, vi } from "vitest";

import { cookieJar } from "@/test/cookies";
import { empty, json, stubTebex } from "@/test/tebex";

import { getOrCreateBasketIdent } from "./basket";

const COOKIE = "tebex_basket_ident";

/** `lookup` answers the request for the existing basket; creating one always works. */
function stubBasket(lookup: () => Response) {
  return stubTebex(({ method }) => (method === "POST" ? json({ ident: "new" }) : lookup()));
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  cookieJar.set(COOKIE, "old");
});

describe("getOrCreateBasketIdent", () => {
  it("keeps an open basket", async () => {
    stubBasket(() => json({ ident: "old", complete: false }));
    expect(await getOrCreateBasketIdent()).toBe("old");
  });

  it.each([
    ["500", () => empty(500)],
    ["502 without a body", () => empty(502)],
    ["502 with an HTML body", () => new Response("<html>bad gateway</html>", { status: 502 })],
    ["429", () => json(null, 429)],
    ["403", () => json(null, 403)],
    ["200 without a basket", () => new Response("{}")],
    ["200 that isn't JSON", () => new Response("<html>maintenance</html>")],
    ["network error", () => { throw new TypeError("fetch failed"); }],
    ["timeout", () => { throw new DOMException("timed out", "TimeoutError"); }],
  ])("keeps the customer's basket on %s", async (_, lookup) => {
    const calls = stubBasket(lookup);
    await expect(getOrCreateBasketIdent()).rejects.toThrow();
    expect(calls.map((call) => call.method)).toEqual(["GET"]);
    expect(cookieJar.get(COOKIE)).toBe("old");
  });

  it.each([
    ["is gone (404)", () => json(null, 404)],
    ["is gone (410)", () => empty(410)],
    ["has been paid", () => json({ ident: "old", complete: true })],
  ])("starts a new basket when the old one %s", async (_, lookup) => {
    stubBasket(lookup);
    expect(await getOrCreateBasketIdent()).toBe("new");
    expect(cookieJar.get(COOKIE)).toBe("new");
  });

  it("starts a basket for a visitor without one", async () => {
    cookieJar.clear();
    const calls = stubBasket(() => empty(500));
    expect(await getOrCreateBasketIdent()).toBe("new");
    expect(calls.map((call) => call.method)).toEqual(["POST"]);
  });
});
