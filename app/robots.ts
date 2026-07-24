import type { MetadataRoute } from "next";

import { getSiteOrigin } from "@/lib/site";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await getSiteOrigin();

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Session-scoped or functional pages with no unique content worth
      // indexing - not disallowed for security (they're already
      // auth/cookie-gated), just crawl budget.
      disallow: ["/admin", "/api", "/account", "/basket", "/checkout"],
    },
    sitemap: `${origin}/sitemap.xml`,
  };
}
