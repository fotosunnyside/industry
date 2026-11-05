import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { signOutAction } from "@/lib/actions/auth";
import { AdminNav } from "./admin-nav";
import { DisplaySettings } from "@/components/a11y/display-settings";

export const metadata: Metadata = { title: { default: "Industry Data", template: "%s · Industry Data" }, robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requirePlatformAdmin();
  const [counts] = await withTenant(user.id, (tx) => tx<{ review: number; missing: number; inReview: number }[]>`
    select (select count(*)::int from catalog_review_queue where status = 'PENDING') as review,
           (select count(distinct normalized_query)::int from catalog_missing_item_requests where status = 'OPEN') as missing,
           (select count(*)::int from assemblies where company_id is null and status = 'IN_REVIEW') as in_review`);
  return (
    <div className="min-h-dvh bg-steel/40 lg:grid lg:grid-cols-[250px_1fr]">
      <aside className="bg-navy px-4 py-4 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto">
        <div className="mb-4 flex items-center justify-between gap-2 lg:block">
          <Logo inverted />
          <div className="mt-0 text-xs font-semibold tracking-widest text-brand uppercase lg:mt-2">Industry Data Console</div>
        </div>
        <AdminNav counts={{ "/admin/review": counts.review, "/admin/missing": counts.missing, "/admin/assemblies": counts.inReview }} />
        <div className="mt-4 hidden space-y-2 border-t border-white/10 pt-4 text-sm lg:mt-auto lg:block">
          <div className="truncate text-white/70">{user.email}</div>
          <DisplaySettings variant="link" className="text-white/80" />
          <Link href="/app" className="flex items-center gap-1 text-white/80 hover:text-white"><ArrowLeft className="size-4" /> Back to app</Link>
          <form action={signOutAction}><button className="text-white/60 hover:text-white">Sign out</button></form>
        </div>
      </aside>
      <main id="main" tabIndex={-1} className="min-w-0 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
