import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { withService } from "@/lib/db";
import { loadProposalDocument } from "@/lib/data/proposal-document";
import { recordProposalViewAction } from "@/lib/actions/proposals";
import { ProposalView } from "@/components/proposal/proposal-view";
import { CustomerActions } from "@/components/proposal/customer-actions";
import { DisplaySettings } from "@/components/a11y/display-settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your proposal", robots: { index: false, follow: false } };

export default async function PublicProposalPage({ params }: PageProps<"/proposal/[token]">) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) notFound();
  const doc = await withService((tx) => loadProposalDocument(tx, { token }));
  if (!doc) notFound();
  await recordProposalViewAction(token);
  const expired = !!doc.validUntil && new Date(`${doc.validUntil}T23:59:59`) < new Date();
  return (
    <div className="min-h-dvh bg-steel/60 pb-16">
      <main id="main" tabIndex={-1} className="mx-auto max-w-3xl px-3 py-6 sm:px-6 sm:py-10">
        <div className="mb-2 flex justify-end"><DisplaySettings /></div>
        <ProposalView doc={doc}>
          <CustomerActions
            token={token}
            status={doc.status}
            expired={expired}
            total={doc.total}
            options={doc.options}
            selectedOptionId={doc.selectedOptionId}
            acceptance={doc.acceptance}
          />
        </ProposalView>
        <p className="mt-6 text-center text-xs text-muted-foreground">Secure proposal powered by Industry Estimating · <a href="/accessibility" className="underline">Accessibility</a></p>
      </main>
    </div>
  );
}
