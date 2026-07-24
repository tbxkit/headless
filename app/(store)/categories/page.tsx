import type { Metadata } from "next";

import { getCategoriesWithPackages } from "@/lib/tebex/queries";
import { CategoriesPage } from "@/components/store/categories/categories-page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Categories" };

export default async function Page() {
  const result = await getCategoriesWithPackages();
  return <CategoriesPage result={result} />;
}
