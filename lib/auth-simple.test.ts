import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { cookieJar } from "@/test/cookies";

import { getSimpleSession, sign, signInSimple } from "./auth-simple";

const COOKIE = "demo_admin_session";
const DAY = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  vi.useFakeTimers();
  expect(await signInSimple("test.admin", "test-password")).toBe(true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("getSimpleSession", () => {
  it("accepts a session, also for a username with a dot", async () => {
    expect(await getSimpleSession()).toMatchObject({ user: { email: "test.admin@admin.local" } });
  });

  it("ends after seven days, even if the browser keeps the cookie", async () => {
    vi.advanceTimersByTime(7 * DAY - 1000);
    expect(await getSimpleSession()).not.toBeNull();
    vi.advanceTimersByTime(1000);
    expect(await getSimpleSession()).toBeNull();
  });

  it.each(["ADMIN_PASSWORD", "ADMIN_USERNAME", "BETTER_AUTH_SECRET"])("ends when %s changes or is removed", async (name) => {
    vi.stubEnv(name, "changed-value");
    expect(await getSimpleSession()).toBeNull();
    vi.stubEnv(name, "");
    expect(await getSimpleSession()).toBeNull();
  });

  it("rejects a cookie that was tampered with", async () => {
    const [expiresAt, signature] = cookieJar.get(COOKIE)!.split(".");
    const values = [
      `${Number(expiresAt) + DAY}.${signature}`,
      `${expiresAt}.${"0".repeat(64)}`,
      `${expiresAt}`,
      "",
      // The format used before sessions had an expiry.
      `test.admin.${sign("test.admin", process.env.BETTER_AUTH_SECRET!)}`,
    ];
    for (const value of values) {
      cookieJar.set(COOKIE, value);
      expect(await getSimpleSession(), value).toBeNull();
    }
  });
});

it("refuses wrong or missing credentials", async () => {
  expect(await signInSimple("test.admin", "wrong")).toBe(false);
  expect(await signInSimple("someone", "test-password")).toBe(false);
  vi.stubEnv("ADMIN_PASSWORD", "");
  expect(await signInSimple("test.admin", "")).toBe(false);
});
