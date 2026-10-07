"use client";

import { AssemblyBuilder } from "./assembly-builder";
import { saveCompanyAssemblyAction, testAssemblyAction } from "@/lib/actions/assemblies";
import type { AssemblyDraft } from "@/lib/assembly-draft";

export function CompanyAssemblyBuilder({ initial, existingId, laborRoles }: { initial: AssemblyDraft; existingId: string | null; laborRoles: { id: string; name: string; isCompany: boolean }[] }) {
  return (
    <AssemblyBuilder
      initial={initial}
      existingId={existingId}
      laborRoles={laborRoles}
      mode="company"
      statuses={["DRAFT", "PUBLISHED"]}
      onSave={(d, status) => saveCompanyAssemblyAction(existingId, d, status as "DRAFT" | "PUBLISHED")}
      onTest={testAssemblyAction}
      afterSaveHref={(id) => `/app/assemblies/${id}`}
    />
  );
}
