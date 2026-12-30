import "server-only";

import { cookies } from "next/headers";
import crypto from "node:crypto";

const COOKIE_NAME = "demo_admin_session";
const SESSION_SECONDS = 60 * 60 * 24 * 7; // 7 days, matches lib/auth.ts's Better Auth session length

export interface SimpleSession {
  user: { name: string; email: string };
}

export function timingSafeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function sign(value: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(value).digest("hex");
}

/**
 * Signs a session that ends at `expiresAt`. The credentials are part of the
 * signed value, so changing either one ends every session, and neither has to
 * be in the cookie.
 */
function signSession(expiresAt: string, username: string, password: string, secret: string): string {
  return sign(`${COOKIE_NAME}:${JSON.stringify([username, password, expiresAt])}`, secret);
}

/**
 * Stateless fallback used only when `REDIS_URL` is unset (see `lib/redis.ts`).
 * `lib/auth-redis-adapter.ts` already falls back to an in-process Map in that
 * case, but relying on mutable server state for admin sessions is fragile -
 * it doesn't reliably survive Next.js dev-mode module reloads - and is more
 * machinery than a zero-setup demo needs. This checks credentials directly
 * against `ADMIN_USERNAME`/`ADMIN_PASSWORD` instead: no database, no session
 * store, nothing that can lose state. The session is an HMAC-signed cookie
 * (keyed by `BETTER_AUTH_SECRET`, already required for the Redis path) so it
 * can't be trivially forged - this still gates real write access (tiers,
 * coupons, baskets), not just a cosmetic login screen.
 *
 * Without a session store there is no way to end one session: signing out only
 * removes the cookie from that browser.
 */
export async function signInSimple(username: string, password: string): Promise<boolean> {
  const expectedUsername = process.env.ADMIN_USERNAME;
  const expectedPassword = process.env.ADMIN_PASSWORD;
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!expectedUsername || !expectedPassword || !secret) return false;
  if (!timingSafeEqual(username, expectedUsername) || !timingSafeEqual(password, expectedPassword)) {
    return false;
  }

  const store = await cookies();
  const expiresAt = String(Date.now() + SESSION_SECONDS * 1000);
  store.set(COOKIE_NAME, `${expiresAt}.${signSession(expiresAt, username, password, secret)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  return true;
}

export async function getSimpleSession(): Promise<SimpleSession | null> {
  // Read the cookies before anything can return: this is what makes Next.js
  // render the calling page per request. Checking the environment first would
  // let a build without these variables prerender it as "not signed in".
  const store = await cookies();

  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!username || !password || !secret) return null;

  const [expiresAt, signature] = store.get(COOKIE_NAME)?.value.split(".") ?? [];
  if (!expiresAt || !signature) return null;
  if (!timingSafeEqual(signature, signSession(expiresAt, username, password, secret))) return null;
  // The browser drops the cookie after seven days, but a copy of it lives on.
  if (Number(expiresAt) <= Date.now()) return null;

  return { user: { name: "Administrator", email: `${username}@admin.local` } };
}

export async function signOutSimple(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}
