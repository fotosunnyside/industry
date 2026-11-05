"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronUp, Loader2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NumberCell } from "@/components/app/number-cell";
import { DemoBadge } from "@/components/app/status-badge";
import { updateEstimatePricingAction } from "@/lib/actions/estimates";
import type { EstimateRow } from "@/lib/data/estimates";
import type { EstimateTotals } from "@/lib/engine";
import { money, num, pct } from "@/lib/format";
import { cn } from "@/lib/utils";

export function SummaryPanel({ estimate, totals, canEdit }: { estimate: EstimateRow; totals: EstimateTotals; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mobileOpen, setMobileOpen] = useState(false);
  const save = (patch: Partial<Pick<EstimateRow, "pricingMethod" | "overheadPercent" | "markupPercent" | "marginPercent" | "taxPercent" | "taxBasis">>) =>
    start(async () => {
      const res = await updateEstimatePricingAction(estimate.id, {
        pricingMethod: patch.pricingMethod ?? estimate.pricingMethod,
        overheadPercent: patch.overheadPercent ?? estimate.overheadPercent,
        markupPercent: patch.markupPercent ?? estimate.markupPercent,
        marginPercent: patch.marginPercent ?? estimate.marginPercent,
        taxPercent: patch.taxPercent ?? estimate.taxPercent,
        taxBasis: patch.taxBasis ?? estimate.taxBasis,
      });
      if (!res.ok) toast.error(res.error);
      else router.refresh();
    });

  const body = (
    <div className="space-y-4">
      <div className="space-y-1.5 text-sm">
        <Row label="Materials" value={totals.material} />
        <Row label="Labor" value={totals.labor} hint={`${num(totals.laborHours, 1)} hr`} />
        <Row label="Equipment" value={totals.equipment} />
        <Row label="Subcontractors" value={totals.subcontractor} />
        <Row label="Allowances" value={totals.allowance} />
        {totals.other > 0 && <Row label="Other" value={totals.other} />}
        <div className="flex items-center justify-between border-t pt-2 font-bold">
          <span className="tracking-wide">DIRECT COST</span>
          <span className="tabular">{money(totals.direct)}</span>
        </div>
      </div>

      <div className="space-y-2 rounded-xl bg-steel/60 p-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold">OVERHEAD</span>
          <div className="flex items-center gap-2">
            <div className="w-20 rounded-md border bg-white">
              <NumberCell ariaLabel="Overhead percent" value={estimate.overheadPercent} suffix="%" disabled={!canEdit} onCommit={(v) => save({ overheadPercent: v ?? 0 })} />
            </div>
            <span className="w-24 text-right tabular">{money(totals.overhead)}</span>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex rounded-lg border bg-white p-0.5" role="radiogroup" aria-label="Pricing method">
            {(["MARKUP", "MARGIN"] as const).map((m) => (
              <button
                key={m}
                role="radio"
                aria-checked={estimate.pricingMethod === m}
                disabled={!canEdit}
                onClick={() => save({ pricingMethod: m })}
                className={cn("rounded-md px-2 py-1 text-xs font-semibold", estimate.pricingMethod === m ? "bg-navy text-white" : "text-muted-foreground")}
              >
                {m === "MARKUP" ? "Markup" : "Gross margin"}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <div className="w-20 rounded-md border bg-white">
              {estimate.pricingMethod === "MARKUP" ? (
                <NumberCell ariaLabel="Markup percent" value={estimate.markupPercent} suffix="%" disabled={!canEdit} onCommit={(v) => save({ markupPercent: v ?? 0 })} />
              ) : (
                <NumberCell ariaLabel="Target gross margin percent" value={estimate.marginPercent} suffix="%" disabled={!canEdit} onCommit={(v) => save({ marginPercent: v ?? 0 })} />
              )}
            </div>
            <span className="w-24 text-right font-semibold tabular">{money(totals.profit)}</span>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">
          PROFIT applied to cost incl. overhead · effective markup {pct(totals.effectiveMarkupPercent)} · gross margin {pct(totals.grossMarginPercent)}
        </p>
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold">TAX</span>
          <div className="flex items-center gap-2">
            <Select value={estimate.taxBasis} disabled={!canEdit} onValueChange={(v) => save({ taxBasis: v as EstimateRow["taxBasis"] })}>
              <SelectTrigger aria-label="Tax applies to" className="h-8 w-28 bg-white text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="SELLING_PRICE">On price</SelectItem>
                <SelectItem value="MATERIALS">On materials</SelectItem>
                <SelectItem value="NONE">No tax</SelectItem>
              </SelectContent>
            </Select>
            {estimate.taxBasis !== "NONE" && (
              <div className="w-16 rounded-md border bg-white">
                <NumberCell ariaLabel="Tax percent" value={estimate.taxPercent} suffix="%" disabled={!canEdit} onCommit={(v) => save({ taxPercent: v ?? 0 })} />
              </div>
            )}
            <span className="w-20 text-right tabular">{money(totals.tax)}</span>
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-navy p-4 text-white">
        <div className="flex items-center justify-between text-xs font-semibold tracking-[0.2em] text-white/70 uppercase">
          Customer price {pending && <Loader2 className="size-3.5 animate-spin" />}
        </div>
        <div className="mt-1 font-display text-4xl font-extrabold tabular">{money(totals.customerPrice, { cents: false })}</div>
        <div className="mt-1 text-xs text-white/70">Selling price {money(totals.sellingPrice)} {totals.tax > 0 && `+ tax ${money(totals.tax)}`}</div>
      </div>
      {(totals.incompleteItems > 0 || totals.usesDemoData) && (
        <div className="space-y-1 text-xs">
          {totals.incompleteItems > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">{totals.incompleteItems} item{totals.incompleteItems === 1 ? "" : "s"} excluded until prices, measurements or productivity are entered.</p>}
          {totals.usesDemoData && <p className="flex items-center gap-1.5 rounded-lg bg-demo/10 px-3 py-2 text-foreground"><DemoBadge /> Some costs are fictional demo values. Replace them before sending.</p>}
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block">
        <div className="sticky top-4 rounded-2xl border bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-display text-sm font-extrabold tracking-[0.15em] text-navy uppercase">Estimate summary</h2>
          {body}
        </div>
      </aside>
      {/* Mobile sticky summary */}
      <div className="fixed inset-x-0 bottom-[calc(57px+env(safe-area-inset-bottom))] z-20 border-t bg-white shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.2)] lg:hidden">
        <button className="flex w-full items-center justify-between px-4 py-2.5" onClick={() => setMobileOpen((o) => !o)} aria-expanded={mobileOpen}>
          <span className="text-left">
            <span className="block text-[10px] font-semibold tracking-widest text-muted-foreground uppercase">Customer price</span>
            <span className="font-display text-xl font-extrabold text-navy tabular">{money(totals.customerPrice, { cents: false })}</span>
          </span>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            Direct {money(totals.direct, { cents: false })} <ChevronUp className={cn("size-4 transition-transform", mobileOpen && "rotate-180")} />
          </span>
        </button>
        {mobileOpen && <div className="max-h-[65dvh] overflow-y-auto border-t px-4 py-3">{body}</div>}
      </div>
    </>
  );
}

function Row({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">
        {label} {hint && <span className="text-[11px]">({hint})</span>}
      </span>
      <span className="tabular">{money(value)}</span>
    </div>
  );
}
