import type { Metadata } from "next";
import { Boxes } from "lucide-react";

import { CategoryTable } from "@/components/admin/category-table";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorPanel } from "@/components/shared/error-panel";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdminSession } from "@/lib/auth";
import { getCategoriesWithPackages } from "@/lib/tebex/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Categories" };

export default async function CategoriesListPage() {
  await requireAdminSession();
  const result = await getCategoriesWithPackages();

  return (
    <div className="space-y-6">
      <PageHeader
        crumbs={[{ label: "Dashboard", href: "/admin" }, { label: "Categories" }]}
        title="Categories"
        description="Storefront categories, including their packages."
      />

      {!result.ok ? (
        <ErrorPanel error={result.error} audience="admin" />
      ) : !result.data.data || result.data.data.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="No categories"
          description="Create categories from the Tebex control panel under Webstore > Categories."
        />
      ) : (
        <CategoryTable categories={result.data.data} />
      )}
    </div>
  );
}
