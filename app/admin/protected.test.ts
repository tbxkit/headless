import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { signInSimple } from "@/lib/auth-simple";
import { cookieJar } from "@/test/cookies";
import { json, stubTebex, type TebexCall } from "@/test/tebex";

// Found on disk instead of listed here, so a new page or action is covered
// without anyone having to remember this file.
const root = join(import.meta.dirname, "(protected)");
const files = readdirSync(root, { recursive: true, encoding: "utf8" })
  .map((file) => file.replaceAll("\\", "/"))
  .filter((file) => /\.tsx?$/.test(file));
const pages = files.filter((file) => /(^|\/)page\.tsx$/.test(file));
const actionFiles = files.filter((file) => /^\s*["']use server["']/m.test(readFileSync(join(root, file), "utf8")));

type Module = Record<string, (...args: unknown[]) => Promise<unknown>>;
const modules = new Map<string, Module>();
beforeAll(async () => {
  for (const file of [...pages, ...actionFiles, "layout.tsx"]) {
    modules.set(file, await import(/* @vite-ignore */ join(root, file)));
  }
}, 60_000);

const props = {
  params: Promise.resolve({ basketIdent: "abc", categoryId: "1", packageId: "1", slug: "terms" }),
  searchParams: Promise.resolve({}),
};
const toLogin = { digest: expect.stringContaining("/admin/login") };

let calls: TebexCall[];
beforeEach(() => {
  const item = { id: 1, slug: "terms" };
  calls = stubTebex(({ path }) => json(/\/(categories|packages|pages|sidebar)$/.test(path) ? [item] : item));
});

it("finds the pages and actions", () => {
  expect(pages.length).toBeGreaterThanOrEqual(14);
  expect(actionFiles.length).toBeGreaterThanOrEqual(4);
});

describe("without a session", () => {
  it.each([...pages, "layout.tsx"])("%s redirects to the login before fetching anything", async (file) => {
    const page = modules.get(file)!;
    await expect(page.default!(props)).rejects.toMatchObject(toLogin);
    if (page.generateMetadata) {
      await expect(page.generateMetadata(props)).rejects.toMatchObject(toLogin);
    }
    expect(calls).toEqual([]);
  });

  it.each(actionFiles)("every action in %s refuses", async (file) => {
    // Filled in completely, so that nothing but the session can stop it.
    const form = new FormData();
    for (const name of ["basketIdent", "coupon_code", "card_number", "creator_code", "returnUrl", "auth_username", "auth_password"]) {
      form.set(name, "abc");
    }
    for (const name of ["package_id", "quantity", "tierId", "usernameId"]) form.set(name, "1");

    const actions = Object.entries(modules.get(file)!);
    expect(actions.length).toBeGreaterThan(0);
    for (const [name, action] of actions) {
      expect(await action({ status: "idle" }, form), name).toEqual({
        status: "error",
        message: "You must be signed in as an admin.",
      });
    }
    expect(calls).toEqual([]);
  });
});

it.each(pages)("%s renders with a session", async (file) => {
  await signInSimple("test.admin", "test-password");
  expect(cookieJar.size).toBe(1);
  expect(await modules.get(file)!.default!(props)).toBeTruthy();
});
