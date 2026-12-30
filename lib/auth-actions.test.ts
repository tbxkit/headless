import { beforeEach, expect, it, vi } from "vitest";

import { cookieJar } from "@/test/cookies";

import { loginAction } from "./auth-actions";

function login(password: string) {
  const form = new FormData();
  form.set("username", "test.admin");
  form.set("password", password);
  return loginAction({ status: "idle" }, form);
}

beforeEach(() => {
  globalThis.__loginAttempts = undefined;
});

it("signs in and redirects to the dashboard", async () => {
  await expect(login("test-password")).rejects.toMatchObject({ digest: expect.stringContaining("/admin") });
  expect([...cookieJar.keys()].sort()).toEqual(["admin_device", "demo_admin_session"]);
});

it("doesn't check the password once throttled", async () => {
  for (let i = 0; i < 5; i++) {
    expect(await login("wrong")).toMatchObject({ message: "Invalid username or password." });
  }
  expect(await login("test-password")).toMatchObject({ status: "error", message: expect.stringContaining("Too many") });
  expect(cookieJar.size).toBe(0);
});

it("refuses to sign in when attempts can't be counted", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  globalThis.__loginAttempts = { get: () => { throw new Error("store down"); } } as never;
  expect(await login("test-password")).toMatchObject({ message: expect.stringContaining("temporarily unavailable") });
  expect(cookieJar.size).toBe(0);
});
