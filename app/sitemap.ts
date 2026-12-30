import type { MetadataRoute } from "next";

import { getSiteOrigin } from "@/lib/site";
import { getAllPackages, getCategoriesWithPackages, getCustomPages } from "@/lib/tebex/queries";

// With NEXT_PUBLIC_SITE_URL set nothing here reads the request, so Next.js would
// prerender it. A build during a Tebex outage would then freeze a sitemap
// without products.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [origin, categoriesResult, packagesResult, pagesResult] = await Promise.all([
    getSiteOrigin(),
    getCategoriesWithPackages(),
    getAllPackages(),
    getCustomPages(),
  ]);

  const categories = categoriesResult.ok ? (categoriesResult.data.data ?? []) : [];
  const packages = packagesResult.ok ? (packagesResult.data.data ?? []) : [];
  const pages = pagesResult.ok
    ? (pagesResult.data.data ?? []).filter((page) => !page.hidden && !page.disabled)
    : [];

  return [
    { url: origin, changeFrequency: "daily", priority: 1 },
    { url: `${origin}/categories`, changeFrequency: "daily", priority: 0.8 },
    { url: `${origin}/packages`, changeFrequency: "daily", priority: 0.8 },
    ...categories.map((category) => ({
      url: `${origin}/categories/${category.id}`,
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
    ...packages.map((pkg) => ({
      url: `${origin}/packages/${pkg.id}`,
      lastModified: pkg.created_at,
      changeFrequency: "daily" as const,
      priority: 0.6,
    })),
    ...pages.map((page) => ({
      url: `${origin}/pages/${page.slug}`,
      lastModified: page.updated_at ?? undefined,
      changeFrequency: "monthly" as const,
      priority: 0.3,
    })),
  ];
}
