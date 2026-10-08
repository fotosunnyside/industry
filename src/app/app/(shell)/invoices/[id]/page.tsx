import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { canEdit, requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { loadInvoice } from "@/lib/data/invoices";
import { InvoiceReview } from "./invoice-review";

export const metadata: Metadata = { title: "Invoice" };
export const dynamic = "force-dynamic";

export default async function InvoicePage({ params }: PageProps<"/app/invoices/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireCompany();
  const invoice = await withTenant(ctx.user.id, (tx) => loadInvoice(tx, ctx.company.id, id));
  if (!invoice) notFound();
  const confirmed = invoice.status === "CONFIRMED";
  return (
    <PageBody wide>
      <PageHeader
        eyebrow={<Link href="/app/invoices" className="hover:underline">Invoices</Link>}
        title={invoice.vendor ?? invoice.file?.fileName ?? "New receipt"}
        description={confirmed ? "Confirmed. These prices are part of your company's cost history." : "Check each line against the document, match it to an item, then confirm. Nothing is saved to your prices until you confirm."}
      />
      <InvoiceReview invoice={invoice} readOnly={confirmed || !canEdit(ctx.role)} />
    </PageBody>
  );
}
