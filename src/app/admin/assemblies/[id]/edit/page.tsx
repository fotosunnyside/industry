import Link from "next/link";
import { notFound } from "next/navigation";
import { IndustryAssemblyBuilder } from "@/components/assembly/industry-builder";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { loadDraft } from "@/lib/data/assemblies";
import { AdminHeader } from "../../../ui";

export const metadata = { title: "Edit assembly" };

export default async function EditIndustryAssembly({ params }: PageProps<"/admin/assemblies/[id]/edit">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const user = await requirePlatformAdmin();
  const data = await withTenant(user.id, async (tx) => ({
    loaded: await loadDraft(tx, id),
    roles: await tx<{ id: string; name: string; isCompany: boolean }[]>`select id, name, false as is_company from labor_roles where company_id is null and is_active order by name`,
  }));
  if (!data.loaded || data.loaded.meta.companyId) notFound();
  const { meta } = data.loaded;
  return (
    <div className="space-y-4">
      <div className="text-sm"><Link href={`/admin/assemblies/${id}`} className="text-muted-foreground hover:underline">← {data.loaded.draft.name}</Link></div>
      <AdminHeader
        title="Edit Industry assembly"
        description={meta.status === "PUBLISHED" || meta.status === "VERIFIED" ? `Saving creates a new version (v${meta.version + 1}). The published version stays live until the new one is published.` : `Editing v${meta.version} (${meta.status.replace("_", " ").toLowerCase()}).`}
      />
      <IndustryAssemblyBuilder initial={data.loaded.draft} existingId={id} laborRoles={data.roles} currentStatus={meta.status === "PUBLISHED" ? "DRAFT" : meta.status} />
    </div>
  );
}
