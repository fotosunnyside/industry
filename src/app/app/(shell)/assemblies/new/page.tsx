import type { Metadata } from "next";
import Link from "next/link";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { CompanyAssemblyBuilder } from "@/components/assembly/company-builder";
import { emptyDraft } from "@/lib/assembly-draft";
import { requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";

export const metadata: Metadata = { title: "New assembly" };

export default async function NewAssemblyPage() {
  const ctx = await requireCompany();
  if (!ctx.can.reusableAssemblies) {
    return (
      <PageBody>
        <PageHeader title="Assembly Builder" description="Build reusable company assemblies with your own formulas, components and modifiers." />
        <div className="rounded-2xl border border-dashed bg-white p-8 text-center">Custom assemblies are included in Solo and above. <Link className="font-semibold underline" href="/app/settings/subscription">See plans</Link></div>
      </PageBody>
    );
  }
  const roles = await withTenant(ctx.user.id, (tx) => tx<{ id: string; name: string; isCompany: boolean }[]>`select id, name, (company_id is not null) as is_company from labor_roles where is_active order by company_id nulls first, name`);
  return (
    <PageBody>
      <PageHeader eyebrow={<Link href="/app/assemblies" className="hover:underline">Assemblies</Link>} title="Assembly Builder" description="Define measurements, components, formulas and modifiers. Test with real numbers before saving." />
      <CompanyAssemblyBuilder initial={emptyDraft()} existingId={null} laborRoles={roles} />
    </PageBody>
  );
}
