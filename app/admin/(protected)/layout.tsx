import type { ReactNode } from "react";

import { AdminShell } from "@/components/admin/admin-shell";
import { requireAdminSession } from "@/lib/auth";
import { getWebstore } from "@/lib/tebex/queries";

// Every /admin/* route except /admin/login (which lives outside this route
// group specifically so it isn't gated by itself) requires a session. The
// check here only protects what this layout renders: each page repeats it,
// see requireAdminSession() in lib/auth.ts. This is Better Auth (or, without
// REDIS_URL, lib/auth-simple.ts's stateless fallback) protecting our own
// dashboard - it has no relationship to Tebex customer accounts/checkout,
// which remain entirely under app/(store)/.
export default async function ProtectedAdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await requireAdminSession();

  // React.cache()-deduped (see lib/tebex/queries.ts), so this costs no
  // extra network call even though app/admin/(protected)/page.tsx also
  // fetches the webstore on the dashboard route.
  const webstoreResult = await getWebstore();
  const storeName = (webstoreResult.ok && webstoreResult.data.data?.name) || undefined;

  return (
    <AdminShell user={session.user} storeName={storeName}>
      {children}
    </AdminShell>
  );
}
