import { IndustryAssemblyBuilder } from "@/components/assembly/industry-builder";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { emptyDraft } from "@/lib/assembly-draft";
import { withTenant } from "@/lib/db";
import { AdminHeader } from "../../ui";

export const metadata = { title: "New assembly" };

export default async function NewIndustryAssembly() {
  const user = await requirePlatformAdmin();
  const roles = await withTenant(user.id, (tx) => tx<{ id: string; name: string; isCompany: boolean }[]>`select id, name, false as is_company from labor_roles where company_id is null and is_active order by name`);
  return (
    <div className="space-y-4">
      <AdminHeader title="New Industry assembly" description="New assemblies start as drafts. Submit for review, verify, then publish to make it available to every company." />
      <IndustryAssemblyBuilder initial={{ ...emptyDraft(), code: "NEW-ASSEMBLY" }} existingId={null} laborRoles={roles} />
    </div>
  );
}
