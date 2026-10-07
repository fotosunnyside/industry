import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { canEdit, requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { loadProposalDocument } from "@/lib/data/proposal-document";
import { config } from "@/lib/config";
import { ProposalEditor } from "./proposal-editor";

export const metadata: Metadata = { title: "Proposal" };

export default async function ProposalPage({ params }: PageProps<"/app/proposals/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireCompany();
  const data = await withTenant(ctx.user.id, async (tx) => {
    const doc = await loadProposalDocument(tx, { id });
    if (!doc) return null;
    const [meta] = await tx<{ estimateId: string; viewedAt: Date | null; events: number }[]>`
      select estimate_id, viewed_at, (select count(*)::int from proposal_events e where e.proposal_id = p.id and e.event_type = 'VIEWED') as events from proposals p where id = ${id}`;
    const [est] = await tx<{ customerPrice: number; updatedAt: Date; incompleteItems: number }[]>`select customer_price, updated_at, incomplete_items from estimates where id = ${meta.estimateId}`;
    return { doc, meta, est };
  });
  if (!data) notFound();
  return (
    <ProposalEditor
      doc={data.doc}
      estimateId={data.meta.estimateId}
      viewCount={data.meta.events}
      estimateTotal={data.est.customerPrice}
      publicUrl={`${config.appUrl}/proposal/${data.doc.token}`}
      canEdit={canEdit(ctx.role)}
    />
  );
}
