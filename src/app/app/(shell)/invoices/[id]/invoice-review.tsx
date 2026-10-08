"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ExternalLink, FileText, Loader2, Plus, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { confirmInvoiceAction, deleteInvoiceAction, saveInvoiceAction, type InvoiceLineInput } from "@/lib/actions/invoices";
import type { InvoiceView } from "@/lib/data/invoices";
import { lineIssues, totalsIssue } from "@/lib/invoices";
import { money, unitMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

type Line = InvoiceLineInput & { key: string; costItemName: string | null; costItemCode: string | null; costItemUnit: string | null };

const METHOD_LABEL: Record<string, string> = {
  VENDOR_MAPPING: "Remembered from this vendor",
  SKU: "SKU match",
  EXACT: "Exact name match",
  FUZZY: "Possible match",
  MANUAL: "Chosen by you",
  NEW_ITEM: "New company item",
};

const numOrNull = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v));

export function InvoiceReview({ invoice, readOnly }: { invoice: InvoiceView; readOnly: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [header, setHeader] = useState({
    documentType: invoice.documentType as "INVOICE" | "RECEIPT" | "PURCHASE_ORDER" | "QUOTE",
    vendor: invoice.vendor,
    invoiceNumber: invoice.invoiceNumber,
    invoiceDate: invoice.invoiceDate,
    subtotal: invoice.subtotal,
    tax: invoice.tax,
    total: invoice.total,
  });
  const [lines, setLines] = useState<Line[]>(() =>
    invoice.lines.map((l) => ({
      key: l.id,
      description: l.description,
      sku: l.sku,
      quantity: l.quantity,
      unit: l.unit,
      unitPrice: l.unitPrice,
      extended: l.extended,
      costItemId: l.costItemId,
      costItemName: l.costItemName,
      costItemCode: l.costItemCode,
      costItemUnit: l.costItemUnit,
      matchMethod: l.matchMethod as Line["matchMethod"],
      matchScore: l.matchScore,
      decision: l.decision as Line["decision"],
      newItem: l.matchMethod === "NEW_ITEM",
      updateSavedCost: l.updateSavedCost,
    })),
  );
  const [picker, setPicker] = useState<string | null>(null);

  const set = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const payload = (): InvoiceLineInput[] =>
    lines.map((l) => ({
      description: l.description, sku: l.sku, quantity: l.quantity, unit: l.unit, unitPrice: l.unitPrice, extended: l.extended, costItemId: l.costItemId,
      matchMethod: l.matchMethod, matchScore: l.matchScore, decision: l.decision, newItem: l.newItem, updateSavedCost: l.updateSavedCost,
    }));
  const totals = useMemo(() => totalsIssue(lines as never, header.subtotal ?? null, header.tax ?? null, header.total ?? null), [lines, header]);
  const useCount = lines.filter((l) => l.decision === "USE").length;
  const pendingCount = lines.filter((l) => l.decision === "PENDING").length;

  const save = () =>
    start(async () => {
      const res = await saveInvoiceAction(invoice.id, header, payload());
      if (!res.ok) toast.error(res.error);
      else {
        toast.success("Draft saved");
        router.refresh();
      }
    });
  const confirm = () =>
    start(async () => {
      const res = await confirmInvoiceAction(invoice.id, header, payload());
      if (!res.ok) return void toast.error(res.error);
      const d = res.data!;
      toast.success(`${d.recorded} ${d.recorded === 1 ? "price" : "prices"} recorded${d.newItems ? `, ${d.newItems} new items` : ""}${d.savedCosts ? `, ${d.savedCosts} saved costs updated` : ""}`);
      router.refresh();
    });

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-4">
        {invoice.extractionNotes && !readOnly && (
          <p className={cn("rounded-xl border px-4 py-3 text-sm", invoice.extractionStatus === "COMPLETE" ? "border-blue-200 bg-blue-50 text-blue-900" : "border-amber-300 bg-amber-50 text-amber-900")}>
            {invoice.extractionNotes}
          </p>
        )}

        <section className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="vendor">Vendor</Label>
            <Input id="vendor" value={header.vendor ?? ""} disabled={readOnly} onChange={(e) => setHeader({ ...header, vendor: e.target.value })} placeholder="e.g. ABC Supply — Tampa" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="invoiceDate">Date</Label>
            <Input id="invoiceDate" type="date" value={header.invoiceDate ?? ""} disabled={readOnly} onChange={(e) => setHeader({ ...header, invoiceDate: e.target.value || null })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="invoiceNumber">Number</Label>
            <Input id="invoiceNumber" value={header.invoiceNumber ?? ""} disabled={readOnly} onChange={(e) => setHeader({ ...header, invoiceNumber: e.target.value || null })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="docType">Type</Label>
            <select id="docType" value={header.documentType} disabled={readOnly} onChange={(e) => setHeader({ ...header, documentType: e.target.value as typeof header.documentType })} className="h-10 w-full rounded-lg border bg-white px-3 text-sm">
              <option value="INVOICE">Supplier invoice</option>
              <option value="RECEIPT">Store receipt</option>
              <option value="PURCHASE_ORDER">Purchase order</option>
              <option value="QUOTE">Supplier quote</option>
            </select>
          </div>
          {(["subtotal", "tax", "total"] as const).map((k) => (
            <div key={k} className="space-y-1.5">
              <Label htmlFor={k}>{k === "subtotal" ? "Subtotal" : k === "tax" ? "Tax" : "Total"}</Label>
              <Input id={k} inputMode="decimal" value={header[k] ?? ""} disabled={readOnly} onChange={(e) => setHeader({ ...header, [k]: numOrNull(e.target.value) })} />
            </div>
          ))}
        </section>

        {totals && <p className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {totals}</p>}

        <div className="space-y-3">
          {lines.map((l, i) => {
            const issues = lineIssues(l as never);
            const unitMismatch = l.costItemUnit && l.unit && l.costItemUnit !== l.unit;
            return (
              <article key={l.key} className={cn("rounded-2xl border bg-white p-4", l.decision === "SKIP" && "opacity-60")}>
                <div className="flex flex-wrap items-start gap-3">
                  <span className="mt-2 w-6 text-right text-xs font-semibold text-muted-foreground tabular">{i + 1}</span>
                  <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                    <Input aria-label={`Line ${i + 1} description`} value={l.description} disabled={readOnly} onChange={(e) => set(l.key, { description: e.target.value })} placeholder="Description as printed" />
                    <Input aria-label={`Line ${i + 1} SKU`} value={l.sku ?? ""} disabled={readOnly} onChange={(e) => set(l.key, { sku: e.target.value || null })} placeholder="SKU / item #" />
                    <div className="grid grid-cols-4 gap-2 sm:col-span-2">
                      <Input aria-label="Quantity" inputMode="decimal" value={l.quantity ?? ""} disabled={readOnly} onChange={(e) => set(l.key, { quantity: numOrNull(e.target.value) })} placeholder="Qty" />
                      <Input aria-label="Unit" value={l.unit ?? ""} disabled={readOnly} onChange={(e) => set(l.key, { unit: e.target.value.toUpperCase() || null })} placeholder="Unit" />
                      <Input aria-label="Unit price" inputMode="decimal" value={l.unitPrice ?? ""} disabled={readOnly} onChange={(e) => set(l.key, { unitPrice: numOrNull(e.target.value) })} placeholder="Unit price" />
                      <Input aria-label="Line total" inputMode="decimal" value={l.extended ?? ""} disabled={readOnly} onChange={(e) => set(l.key, { extended: numOrNull(e.target.value) })} placeholder="Line total" />
                    </div>
                  </div>
                  {!readOnly && (
                    <div className="flex shrink-0 rounded-lg border p-0.5 text-sm" role="radiogroup" aria-label={`Line ${i + 1} decision`}>
                      {(["USE", "SKIP"] as const).map((d) => (
                        <button key={d} type="button" role="radio" aria-checked={l.decision === d} onClick={() => set(l.key, { decision: d })} className={cn("rounded-md px-3 py-1.5 font-medium", l.decision === d ? (d === "USE" ? "bg-navy text-white" : "bg-steel text-navy") : "text-muted-foreground")}>
                          {d === "USE" ? "Use" : "Skip"}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 pl-9 text-sm">
                  {l.costItemId ? (
                    <>
                      <span className="font-medium text-navy">→ {l.costItemName}</span>
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", l.matchMethod === "FUZZY" ? "bg-amber-100 text-amber-800" : "bg-steel text-navy")}>
                        {l.matchMethod === "FUZZY" && (l.matchScore ?? 0) >= 0.8 ? "Likely match — check it" : METHOD_LABEL[l.matchMethod ?? "MANUAL"]}{l.matchMethod === "FUZZY" && l.matchScore && l.matchScore < 0.8 ? ` · ${Math.round(l.matchScore * 100)}%` : ""}
                      </span>
                    </>
                  ) : l.newItem ? (
                    <span className="font-medium text-navy">→ New company item “{l.description.slice(0, 60)}”</span>
                  ) : (
                    <span className="text-amber-700">Not matched to an item</span>
                  )}
                  {!readOnly && (
                    <>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setPicker(picker === l.key ? null : l.key)}><Search className="size-3.5" /> {l.costItemId ? "Change" : "Find item"}</Button>
                      {!l.costItemId && !l.newItem && <Button type="button" size="sm" variant="ghost" onClick={() => set(l.key, { newItem: true, decision: "USE" })}><Plus className="size-3.5" /> Add as new item</Button>}
                      {(l.costItemId || l.newItem) && <Button type="button" size="sm" variant="ghost" aria-label="Clear match" onClick={() => set(l.key, { costItemId: null, costItemName: null, costItemCode: null, costItemUnit: null, matchMethod: null, newItem: false })}><X className="size-3.5" /></Button>}
                      {l.costItemId && (
                        <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                          <input type="checkbox" className="size-4" checked={l.updateSavedCost} onChange={(e) => set(l.key, { updateSavedCost: e.target.checked })} /> Also update my saved cost
                        </label>
                      )}
                    </>
                  )}
                </div>
                {picker === l.key && !readOnly && (
                  <ItemSearch
                    initial={l.description}
                    onPick={(it) => {
                      set(l.key, { costItemId: it.id, costItemName: it.name, costItemCode: it.itemCode, costItemUnit: it.defaultUnit, matchMethod: "MANUAL", matchScore: null, newItem: false, decision: "USE" });
                      setPicker(null);
                    }}
                  />
                )}
                {(issues.length > 0 || unitMismatch) && l.decision !== "SKIP" && (
                  <ul className="mt-2 space-y-0.5 pl-9 text-xs text-amber-800">
                    {issues.map((x) => <li key={x}>• {x}</li>)}
                    {unitMismatch && <li>• The item is priced per {l.costItemUnit}; this line is per {l.unit}. It will be stored per {l.unit} and converted only where the units convert safely.</li>}
                  </ul>
                )}
                {readOnly && l.costItemId && l.decision === "USE" && (
                  <p className="mt-2 pl-9 text-xs text-muted-foreground">Recorded at {unitMoney(l.unitPrice)}/{l.unit} · <Link href={`/app/catalog/items/${l.costItemId}`} className="underline">price history</Link></p>
                )}
              </article>
            );
          })}
          {!readOnly && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setLines((ls) => [...ls, { key: `new-${Date.now()}`, description: "", sku: null, quantity: null, unit: "EA", unitPrice: null, extended: null, costItemId: null, costItemName: null, costItemCode: null, costItemUnit: null, matchMethod: null, matchScore: null, decision: "USE", updateSavedCost: false }])}
            >
              <Plus className="size-4" /> Add line
            </Button>
          )}
        </div>
      </div>

      <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
        {invoice.file && (
          <section className="rounded-2xl border bg-white p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-navy"><FileText className="size-4 shrink-0" /><span className="truncate">{invoice.file.fileName}</span></h2>
              <a href={`/api/files/${invoice.file.id}`} target="_blank" rel="noreferrer" className="flex shrink-0 items-center gap-1 text-sm underline">Open <ExternalLink className="size-3.5" /></a>
            </div>
            {invoice.file.mimeType.startsWith("image/") ? (
              <a href={`/api/files/${invoice.file.id}`} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- authenticated file route */}
                <img src={`/api/files/${invoice.file.id}`} alt="Uploaded invoice" className="max-h-[70vh] w-full rounded-lg border object-contain" />
              </a>
            ) : (
              <p className="text-sm text-muted-foreground">Open the document in a new tab to compare it with the lines.</p>
            )}
          </section>
        )}
        {!readOnly ? (
          <section className="space-y-3 rounded-2xl border bg-white p-4">
            <div className="text-sm">
              <div><strong className="tabular">{useCount}</strong> {useCount === 1 ? "line" : "lines"} will be recorded as your actual costs{header.invoiceDate ? `, dated ${header.invoiceDate}` : ""}.</div>
              {pendingCount > 0 && <div className="text-amber-700">{pendingCount} {pendingCount === 1 ? "line still needs" : "lines still need"} a decision (Use or Skip).</div>}
            </div>
            <Button variant="brand" className="w-full" disabled={pending || pendingCount > 0 || useCount === 0} onClick={confirm}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Confirm prices
            </Button>
            <Button variant="outline" className="w-full" disabled={pending} onClick={save}>Save draft</Button>
            <Button
              variant="ghost"
              className="w-full text-destructive"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await deleteInvoiceAction(invoice.id);
                  if (!res.ok) return void toast.error(res.error);
                  router.push("/app/invoices");
                })
              }
            >
              <Trash2 className="size-4" /> Delete draft
            </Button>
            <p className="text-xs text-muted-foreground">Confirmed prices are dated by the invoice and become your “Company actual cost” — estimates use them ahead of any reference price.</p>
          </section>
        ) : (
          <section className="rounded-2xl border bg-white p-4 text-sm">
            <div className="font-semibold text-navy">{invoice.status === "CONFIRMED" ? "Confirmed" : "View only"}</div>
            <div className="text-muted-foreground">{useCount} prices recorded{header.total !== null ? ` · invoice total ${money(header.total)}` : ""}.</div>
          </section>
        )}
      </aside>
    </div>
  );
}

function ItemSearch({ initial, onPick }: { initial: string; onPick: (it: { id: string; name: string; itemCode: string; defaultUnit: string }) => void }) {
  const [q, setQ] = useState(initial.slice(0, 60));
  const [results, setResults] = useState<{ id: string; name: string; itemCode: string; defaultUnit: string; isCompany: boolean }[] | null>(null);
  const [loading, setLoading] = useState(false);
  const search = async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/catalog/items?q=${encodeURIComponent(q)}&limit=10`);
      if (r.ok) setResults((await r.json()).results);
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className="mt-3 space-y-2 rounded-xl border bg-steel/40 p-3 sm:ml-9">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the catalog" placeholder="Search the catalog" />
        <Button type="submit" variant="outline" disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}</Button>
      </form>
      {results && results.length === 0 && <p className="text-sm text-muted-foreground">No matches. Use “Add as new item” instead.</p>}
      {results && results.length > 0 && (
        <ul className="divide-y rounded-lg border bg-white">
          {results.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => onPick(r)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-steel/50">
                <span className="min-w-0 truncate">{r.name}{r.isCompany && <span className="ml-1 rounded bg-brand/20 px-1 text-xs font-semibold text-navy">Company</span>}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{r.itemCode} · per {r.defaultUnit}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
