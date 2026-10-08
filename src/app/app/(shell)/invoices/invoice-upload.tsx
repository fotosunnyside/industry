"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileUp, Loader2, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createManualInvoiceAction, uploadInvoiceAction } from "@/lib/actions/invoices";

export function InvoiceUpload({ aiEnabled }: { aiEnabled: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <section className="rounded-2xl border bg-white p-4 sm:p-5">
      <form
        className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          start(async () => {
            const res = await uploadInvoiceAction(fd);
            if (!res.ok) return void toast.error(res.error);
            router.push(`/app/invoices/${res.data!.id}`);
          });
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="invoice-file">Invoice, receipt or quote</Label>
          <Input id="invoice-file" name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp,.csv,text/csv" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="documentType">Document type</Label>
          <select id="documentType" name="documentType" defaultValue="INVOICE" className="h-10 w-full rounded-lg border bg-white px-3 text-sm">
            <option value="INVOICE">Supplier invoice</option>
            <option value="RECEIPT">Store receipt</option>
            <option value="PURCHASE_ORDER">Purchase order</option>
            <option value="QUOTE">Supplier quote</option>
          </select>
        </div>
        <Button type="submit" variant="brand" disabled={pending}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <FileUp className="size-4" />} {pending && aiEnabled ? "Reading…" : "Upload"}
        </Button>
      </form>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{aiEnabled ? "PDFs and photos are read automatically; you check every line before anything is saved." : "CSV files are read automatically. For PDFs and photos you'll type the lines (automatic reading isn't configured)."}</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await createManualInvoiceAction();
              if (!res.ok) return void toast.error(res.error);
              router.push(`/app/invoices/${res.data!.id}`);
            })
          }
        >
          <PenLine className="size-4" /> Enter a receipt by hand
        </Button>
      </div>
    </section>
  );
}
