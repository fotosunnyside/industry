import type { Metadata } from "next";
import Link from "next/link";
import { Receipt } from "lucide-react";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { canEdit, requireCompany } from "@/lib/auth/context";
import { isAiEnabled } from "@/lib/config";
import { withTenant } from "@/lib/db";
import { date, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { InvoiceUpload } from "./invoice-upload";

export const metadata: Metadata = { title: "Invoices" };
export const dynamic = "force-dynamic";

export default async function InvoicesPage() {
  const ctx = await requireCompany();
  const { rows, stats } = await withTenant(ctx.user.id, async (tx) => ({
    rows: await tx<{ id: string; documentType: string; vendor: string | null; invoiceNumber: string | null; invoiceDate: string | null; total: number | null; status: string; lines: number; used: number; fileName: string | null; createdAt: Date }[]>`
      select i.id, i.document_type, i.vendor, i.invoice_number, i.invoice_date, i.total, i.status, f.file_name, i.created_at,
        (select count(*)::int from invoice_lines l where l.invoice_id = i.id) as lines,
        (select count(*)::int from invoice_lines l where l.invoice_id = i.id and l.observation_id is not null) as used
      from invoices i left join uploaded_files f on f.id = i.file_id
      where i.company_id = ${ctx.company.id} order by i.created_at desc limit 200`,
    stats: (await tx<{ prices: number; items: number; vendors: number }[]>`
      select count(*)::int as prices, count(distinct cost_item_id)::int as items, count(distinct metadata ->> 'vendor')::int as vendors
      from pricing_observations where company_id = ${ctx.company.id} and source_type = 'INVOICE'`)[0],
  }));
  return (
    <PageBody>
      <PageHeader
        title="Invoices"
        description="Upload supplier invoices and receipts. Confirmed lines become your own actual costs, which your estimates use ahead of any reference price."
      />
      <div className="grid grid-cols-3 gap-3 sm:max-w-xl">
        {[["Prices recorded", stats.prices], ["Items priced", stats.items], ["Vendors", stats.vendors]].map(([l, v]) => (
          <div key={String(l)} className="rounded-2xl border bg-white p-4">
            <div className="text-xs font-medium text-muted-foreground">{l}</div>
            <div className="font-display text-2xl font-bold text-navy tabular">{v}</div>
          </div>
        ))}
      </div>
      {canEdit(ctx.role) && <InvoiceUpload aiEnabled={isAiEnabled()} />}
      {rows.length === 0 ? (
        <EmptyState icon={Receipt} title="No invoices yet" description="Upload a PDF, a phone photo of a receipt, or a CSV export from your supplier's portal." />
      ) : (
        <div tabIndex={0} className="overflow-x-auto rounded-2xl border bg-white">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-steel/60 text-left text-xs text-muted-foreground uppercase">
              <tr><th className="px-4 py-2.5 font-semibold">Vendor</th><th className="px-3 py-2.5 font-semibold">Date</th><th className="px-3 py-2.5 font-semibold">Number</th><th className="px-3 py-2.5 text-right font-semibold">Total</th><th className="px-3 py-2.5 text-right font-semibold">Prices recorded</th><th className="px-3 py-2.5 font-semibold">Status</th></tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-steel/30">
                  <td className="px-4 py-2.5">
                    <Link href={`/app/invoices/${r.id}`} className="font-medium text-navy hover:underline">{r.vendor ?? r.fileName ?? "Untitled"}</Link>
                    <div className="text-xs text-muted-foreground">{r.documentType.replace("_", " ").toLowerCase()}{r.fileName && r.vendor ? ` · ${r.fileName}` : ""}</div>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{r.invoiceDate ? date(r.invoiceDate) : "—"}</td>
                  <td className="px-3 py-2.5">{r.invoiceNumber ?? "—"}</td>
                  <td className="px-3 py-2.5 text-right tabular">{r.total === null ? "—" : money(r.total)}</td>
                  <td className="px-3 py-2.5 text-right tabular">{r.status === "CONFIRMED" ? `${r.used} of ${r.lines}` : `${r.lines} lines`}</td>
                  <td className="px-3 py-2.5">
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", r.status === "CONFIRMED" ? "bg-success/15 text-success" : "bg-amber-100 text-amber-800")}>
                      {r.status === "CONFIRMED" ? "Confirmed" : "Needs review"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageBody>
  );
}
