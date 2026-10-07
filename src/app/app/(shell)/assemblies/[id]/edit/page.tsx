import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { CompanyAssemblyBuilder } from "@/components/assembly/company-builder";
import { requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { loadDraft } from "@/lib/data/assemblies";

export const metadata: Metadata = { title: "Edit assembly" };

export default async function EditAssemblyPage({ params }: PageProps<"/app/assemblies/[id]/edit">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireCompany();
  const data = await withTenant(ctx.user.id, async (tx) => {
    const loaded = await loadDraft(tx, id);
    const roles = await tx<{ id: string; name: string; isCompany: boolean }[]>`select id, name, (company_id is not null) as is_company from labor_roles where is_active order by company_id nulls first, name`;
    return { loaded, roles };
  });
  if (!data.loaded) notFound();
  if (data.loaded.meta.companyId !== ctx.company.id) redirect(`/app/assemblies/${id}`);
  return (
    <PageBody>
      <PageHeader eyebrow={<Link href={`/app/assemblies/${id}`} className="hover:underline">{data.loaded.draft.name}</Link>} title="Edit assembly" description={`Version ${data.loaded.meta.version} · saving a published assembly creates a new version; existing estimates keep their snapshots.`} />
      <CompanyAssemblyBuilder initial={data.loaded.draft} existingId={id} laborRoles={data.roles} />
    </PageBody>
  );
}
