import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ErrorPanel } from "@/components/shared/error-panel";
import { Button } from "@/components/ui/button";
import { stripHtml } from "@/lib/format";
import { getCustomPages } from "@/lib/tebex/queries";
import { StorePage } from "@/components/store/common/page-container";
import { CMSPage } from "@/components/store/pages/cms-page";

export const dynamic = "force-dynamic";

type CMSPageProps = { params: Promise<{ slug: string }> };

async function findVisiblePage(slug: string) {
  const result = await getCustomPages();
  if (!result.ok) return result;
  const page = result.data.data?.find((candidate) => candidate.slug === slug);
  return { ok: true as const, data: page && !page.hidden && !page.disabled ? page : undefined };
}

export async function generateMetadata({ params }: CMSPageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await findVisiblePage(slug);
  const page = result.ok ? result.data : undefined;
  if (!page) return {};
  return {
    title: page.title,
    description: page.content ? stripHtml(page.content).slice(0, 160) : undefined,
  };
}

export default async function Page({ params }: CMSPageProps) {
  const { slug } = await params;
  const result = await findVisiblePage(slug);

  if (!result.ok) {
    return (
      <StorePage>
        <ErrorPanel
          error={result.error}
          action={
            <Button size="sm" variant="outline" render={<Link href={`/pages/${slug}`} />}>
              Try again
            </Button>
          }
        />
      </StorePage>
    );
  }

  const page = result.data;
  if (!page) notFound();

  return <CMSPage page={page} />;
}
