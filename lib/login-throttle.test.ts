import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { cookieJar } from "@/test/cookies";

import { beginLoginAttempt } from "./login-throttle";

const store = vi.hoisted(() => ({ redis: null as unknown }));
vi.mock("./redis", () => ({
  get redis() {
    return store.redis;
  },
}));

const MINUTE = 60 * 1000;

/** The few commands the throttle uses, with the semantics Redis documents. */
function fakeRedis() {
  const rows = new Map<string, { value: number; expiresAt: number }>();
  const live = (key: string) => {
    const row = rows.get(key);
    return row && row.expiresAt > Date.now() ? row : undefined;
  };
  return {
    del: async (key: string) => rows.delete(key),
    multi() {
      const replies: [null, unknown][] = [];
      const chain = {
        set(key: string, value: number, _px: "PX", ttl: number) {
          const isNew = !live(key);
          if (isNew) rows.set(key, { value, expiresAt: Date.now() + ttl });
          replies.push([null, isNew ? "OK" : null]);
          return chain;
        },
        incr(key: string) {
          replies.push([null, ++live(key)!.value]);
          return chain;
        },
        pttl(key: string) {
          replies.push([null, live(key)!.expiresAt - Date.now()]);
          return chain;
        },
        exec: async () => replies,
      };
      return chain;
    },
  };
}

async function attempt(times: number, username = "admin") {
  const results: boolean[] = [];
  for (let i = 0; i < times; i++) results.push((await beginLoginAttempt(username)).allowed);
  return results.filter(Boolean).length;
}

afterEach(() => {
  vi.useRealTimers();
});

describe.each(["memory", "Redis"])("login throttle in %s", (mode) => {
  beforeEach(() => {
    vi.useFakeTimers();
    globalThis.__loginAttempts = undefined;
    store.redis = mode === "Redis" ? fakeRedis() : null;
  });

  it("allows five attempts per username, whatever the capitals", async () => {
    expect(await attempt(3, "admin")).toBe(3);
    expect(await attempt(5, "ADMIN")).toBe(2);
    expect(await attempt(1, "other")).toBe(1);
  });

  it("counts parallel attempts", async () => {
    const attempts = await Promise.all(Array.from({ length: 30 }, () => beginLoginAttempt("admin")));
    expect(attempts.filter((result) => result.allowed)).toHaveLength(5);
  });

  it("ends the block after five minutes, without extending it", async () => {
    await attempt(6);
    vi.advanceTimersByTime(4 * MINUTE);
    const blocked = await beginLoginAttempt("admin");
    expect(blocked).toMatchObject({ allowed: false, retryAfterSeconds: 60 });
    vi.advanceTimersByTime(MINUTE);
    expect(await attempt(1)).toBe(1);
  });

  it("starts over after a successful sign-in", async () => {
    await attempt(4);
    await (await beginLoginAttempt("admin")).succeed();
    cookieJar.clear();
    expect(await attempt(6)).toBe(5);
  });

  it("gives a browser that signed in before its own ten attempts", async () => {
    await (await beginLoginAttempt("admin")).succeed();
    const device = cookieJar.get("admin_device")!;

    cookieJar.clear();
    expect(await attempt(6)).toBe(5);

    cookieJar.set("admin_device", device);
    expect(await attempt(11)).toBe(10);
  });

  it("doesn't recognise a forged device cookie or one for another user", async () => {
    await (await beginLoginAttempt("other")).succeed();
    expect(await attempt(6, "admin")).toBe(5);
    cookieJar.set("admin_device", `${crypto.randomUUID()}.${"0".repeat(64)}`);
    expect(await attempt(1, "admin")).toBe(0);
  });
});
