"use client";

import { AssemblyBuilder } from "./assembly-builder";
import { testAssemblyAction } from "@/lib/actions/assemblies";
import { saveIndustryAssemblyAction } from "@/lib/actions/admin";
import type { AssemblyDraft } from "@/lib/assembly-draft";

/** Industry assembly builder (admin console): same builder, Industry review workflow statuses. */
export function IndustryAssemblyBuilder({ initial, existingId, laborRoles, currentStatus }: { initial: AssemblyDraft; existingId: string | null; laborRoles: { id: string; name: string; isCompany: boolean }[]; currentStatus?: string }) {
  return (
    <AssemblyBuilder
      initial={initial}
      existingId={existingId}
      laborRoles={laborRoles}
      mode="industry"
      statuses={["DRAFT", "IN_REVIEW", "VERIFIED", "PUBLISHED"]}
      defaultStatus={currentStatus && currentStatus !== "DEPRECATED" ? currentStatus : "DRAFT"}
      onSave={(d, status) => saveIndustryAssemblyAction(existingId, d, status)}
      onTest={testAssemblyAction}
      afterSaveHref={(id) => `/admin/assemblies/${id}`}
    />
  );
}
