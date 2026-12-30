import "server-only";

import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { redisAdapter } from "./auth-redis-adapter";
import { getSimpleSession } from "./auth-simple";
import { redis } from "./redis";

/**
 * Authenticates administrators of this application (the /admin dashboard)
 * only. It has nothing to do with Tebex customer accounts, baskets, or
 * checkout - those are handled entirely by the Tebex Headless API (see
 * `lib/tebex/*` and `lib/store/*`). Every user this system knows about is an
 * administrator; there is no separate customer identity here.
 *
 * `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` are read from the environment
 * automatically and intentionally not set here.
 */
export const auth = betterAuth({
  appName: "Store Admin",
  database: redisAdapter(),
  emailAndPassword: {
    enabled: true,
    // No public registration - the only administrator accounts are the
    // bootstrap admin (see lib/auth-bootstrap.ts) and whoever an existing
    // administrator creates later through an internal, authenticated flow.
    disableSignUp: true,
  },
  // This app has no route handler for Better Auth: everything goes through
  // `auth.api.*`, which this list doesn't affect. It's here so that adding a
  // handler later doesn't bring these routes back.
  disabledPaths: [
    // The same password check as lib/auth-actions.ts's `loginAction`, without
    // its throttle.
    "/sign-in/username",
    "/sign-in/email",
    // Both tell anyone whether a username exists. Sign-up does so even with
    // `disableSignUp`, because the username plugin checks first.
    "/is-username-available",
    "/sign-up/email",
  ],
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh once per day of activity
  },
  user: {
    additionalFields: {
      // Every account here is an administrator today. This field is a seam
      // for future differentiation (e.g. "owner" vs "admin") without a
      // schema migration once roles/permissions are actually needed.
      role: {
        type: "string",
        defaultValue: "admin",
        input: false,
      },
    },
  },
  plugins: [
    // Sign-in by username (e.g. "admin") instead of email, for a simpler v1
    // login. Better Auth's `user` table always has an `email` column
    // underneath - the bootstrap admin gets a placeholder one (see
    // lib/auth-bootstrap.ts), but nothing in the UI ever shows or asks for
    // it. A v2 that wants real email flows (verification, password reset
    // emails) can add `email` back to the login form later without
    // touching this schema.
    username(),
    // Lets Better Auth set/clear session cookies when its API is called
    // directly from Next.js Server Components/Actions (e.g. the bootstrap
    // script and the admin layout's session check).
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;

/**
 * The current request's admin session, or `null`, checked the same way
 * regardless of `REDIS_URL` (see lib/auth-simple.ts). Wrapped in React's
 * `cache()` so the layout, page and `generateMetadata` of one render share a
 * single lookup.
 */
export const getAdminSession = cache(async () =>
  redis ? auth.api.getSession({ headers: await headers() }) : getSimpleSession()
);

/**
 * Returns the admin session or redirects to the login page. Every page under
 * app/admin/(protected)/ must await this before fetching anything, and so
 * must its `generateMetadata` if it fetches. The check in the layout does not
 * protect them: Next.js renders a layout and its page independently, so the
 * page's output is sent even when the layout redirects, and a client can ask
 * for the page without the layout.
 */
export async function requireAdminSession() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  return session;
}

/**
 * True if the current request has a valid admin session. Server Actions are
 * callable directly over HTTP once deployed, bypassing whatever a page's own
 * layout-level session check would otherwise enforce - every admin Server
 * Action that mutates data must call this itself, not rely on
 * app/admin/(protected)/layout.tsx alone.
 */
export async function hasAdminSession(): Promise<boolean> {
  return (await getAdminSession()) !== null;
}
