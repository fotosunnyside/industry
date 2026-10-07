import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireCompany, canEdit } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { computeEstimate } from "@/lib/data/estimates";
import { getPriceIntelligence, getReviewSuggestions } from "@/lib/data/intelligence";
import { EstimateWorkspace } from "./workspace";

export const metadata: Metadata = { title: "Estimate" };

export default async function EstimatePage({ params, searchParams }: PageProps<"/app/estimates/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireCompany();
  const includeDemo = sp.demoRange === "1";
  const data = await withTenant(ctx.user.id, async (tx) => {
    const computed = await computeEstimate(tx, id);
    if (!computed) return null;
    const [project] = await tx<{ id: string; name: string; status: string; addressLine1: string | null; city: string | null; state: string | null; postalCode: string | null; clientId: string | null }[]>`
      select id, name, status, address_line1, city, state, postal_code, client_id from projects where id = ${computed.estimate.projectId}`;
    const [client] = project.clientId
      ? await tx<{ id: string; firstName: string | null; lastName: string | null; companyName: string | null; email: string | null; phone: string | null }[]>`
          select id, first_name, last_name, company_name, email, phone from clients where id = ${project.clientId}`
      : [];
    const proposals = await tx<{ id: string; proposalNumber: string; status: string; total: number; createdAt: Date }[]>`
      select id, proposal_number, status, total, created_at from proposals where estimate_id = ${id} order by created_at desc`;
    const suggestions = ctx.can.estimateReview ? await getReviewSuggestions(tx, ctx.company.id, computed) : [];
    const intelligence = ctx.can.priceIntelligence ? await getPriceIntelligence(tx, ctx.company.id, computed, includeDemo) : null;
    const files = await tx<{ id: string; fileName: string; purpose: string; mimeType: string }[]>`
      select id, file_name, purpose, mime_type from uploaded_files where estimate_id = ${id} order by created_at`;
    return { computed, project, client: client ?? null, proposals, suggestions, intelligence, files };
  });
  if (!data) notFound();
  return (
    <EstimateWorkspace
      computed={data.computed}
      project={data.project}
      client={data.client}
      proposals={data.proposals}
      suggestions={data.suggestions}
      intelligence={data.intelligence}
      files={data.files}
      canEdit={canEdit(ctx.role)}
      entitlements={{ review: ctx.can.estimateReview, intelligence: ctx.can.priceIntelligence, companyCatalog: ctx.can.companyCatalog }}
    />
  );
}
