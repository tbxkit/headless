import "server-only";

import { cookies } from "next/headers";
import crypto from "node:crypto";

import { sign, timingSafeEqual } from "./auth-simple";
import { redis } from "./redis";

/**
 * Limits password guessing on the admin login, for both sign-in paths (see
 * `loginAction`). Counters live in Redis when `REDIS_URL` is set and in this
 * process otherwise.
 *
 * Attempts are counted per username, not per client IP: this app can't know
 * whether `x-forwarded-for` was set by a proxy or by the attacker. On its own
 * that would let anyone who knows the username lock the admin out, so a
 * browser that has signed in before carries a signed device cookie and gets
 * its own counter. Somebody hammering the login from elsewhere can't use up
 * the attempts of that browser. See docs/authentication.md for the trade-offs.
 */
const MAX_ATTEMPTS_UNKNOWN_DEVICE = 5;
const MAX_ATTEMPTS_KNOWN_DEVICE = 10;
const WINDOW_MS = 5 * 60 * 1000;
const MAX_MEMORY_ENTRIES = 10_000;

const KEY_PREFIX = "login-attempts";
const DEVICE_COOKIE_NAME = "admin_device";
const DEVICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 180; // 180 days

interface Counter {
  count: number;
  expiresAt: number;
}

// On `globalThis` for the same reason as the client in lib/redis.ts: every
// copy of this module in the process has to share one set of counters.
declare global {
  var __loginAttempts: Map<string, Counter> | undefined;
}

export interface LoginAttempt {
  allowed: boolean;
  retryAfterSeconds: number;
  /** Clears the counter and marks this browser as a known device. */
  succeed: () => Promise<void>;
}

/** Adds one attempt. The window starts at the first attempt and is never
 * extended, so attempts made while blocked don't prolong the block. */
async function increment(key: string): Promise<{ count: number; ttlMs: number }> {
  if (redis) {
    const results = await redis
      .multi()
      .set(key, 0, "PX", WINDOW_MS, "NX")
      .incr(key)
      .pttl(key)
      .exec();
    const [countError, count] = results?.[1] ?? [];
    const [ttlError, ttlMs] = results?.[2] ?? [];
    if (countError || ttlError || typeof count !== "number" || typeof ttlMs !== "number") {
      throw countError ?? ttlError ?? new Error("Unexpected Redis reply while counting login attempts.");
    }
    return { count, ttlMs };
  }

  const counters = (globalThis.__loginAttempts ??= new Map());
  const now = Date.now();
  let counter = counters.get(key);
  if (!counter || counter.expiresAt <= now) {
    counters.delete(key);
    if (counters.size >= MAX_MEMORY_ENTRIES) {
      // Every window has the same length, so insertion order is expiry order.
      const oldestKey = counters.keys().next().value;
      if (oldestKey !== undefined) counters.delete(oldestKey);
    }
    counter = { count: 0, expiresAt: now + WINDOW_MS };
    counters.set(key, counter);
  }
  counter.count += 1;
  return { count: counter.count, ttlMs: counter.expiresAt - now };
}

async function clear(key: string): Promise<void> {
  if (redis) await redis.del(key);
  else globalThis.__loginAttempts?.delete(key);
}

function deviceSignature(username: string, deviceId: string, secret: string): string {
  return sign(`${DEVICE_COOKIE_NAME}:${username}:${deviceId}`, secret);
}

/** The id from this browser's device cookie, if it was issued for `username`. */
async function getKnownDeviceId(username: string): Promise<string | null> {
  const secret = process.env.BETTER_AUTH_SECRET;
  const [deviceId, signature] = (await cookies()).get(DEVICE_COOKIE_NAME)?.value.split(".") ?? [];
  if (!secret || !deviceId || !signature) return null;
  return timingSafeEqual(signature, deviceSignature(username, deviceId, secret)) ? deviceId : null;
}

async function rememberDevice(username: string, deviceId: string): Promise<void> {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) return;
  (await cookies()).set(DEVICE_COOKIE_NAME, `${deviceId}.${deviceSignature(username, deviceId, secret)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/admin",
    maxAge: DEVICE_COOKIE_MAX_AGE,
  });
}

/**
 * Registers a sign-in attempt. Call this before checking the password and
 * don't check it when `allowed` is false: counting first keeps parallel
 * requests within the limit.
 */
export async function beginLoginAttempt(rawUsername: string): Promise<LoginAttempt> {
  // Better Auth looks usernames up in lowercase.
  const username = rawUsername.toLowerCase();
  const deviceId = await getKnownDeviceId(username);
  const bucket = deviceId ? `device:${deviceId}` : "unknown";
  const usernameHash = crypto.createHash("sha256").update(username).digest("hex");
  const key = `${KEY_PREFIX}:${usernameHash}:${bucket}`;

  const { count, ttlMs } = await increment(key);
  return {
    allowed: count <= (deviceId ? MAX_ATTEMPTS_KNOWN_DEVICE : MAX_ATTEMPTS_UNKNOWN_DEVICE),
    retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / 1000)),
    succeed: async () => {
      await clear(key);
      await rememberDevice(username, deviceId ?? crypto.randomUUID());
    },
  };
}
