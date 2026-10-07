"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfidenceBadge, DemoBadge } from "@/components/app/status-badge";
import type { PriceResolution } from "@/lib/engine";
import { date, unitMoney } from "@/lib/format";

interface Candidate {
  id: string;
  kind: string;
  price: number;
  convertedPrice: number | null;
  unit: string;
  sourceType: string;
  sourceName: string;
  observedAt: string;
  regionName?: string | null;
  postalCode?: string | null;
  verified: boolean;
  isDemo: boolean;
  tierLabel: string | null;
  excludedReason?: string;
  companyOwned: boolean;
}

interface Details {
  item: { name: string; itemCode: string } | null;
  unit: string;
  selected: Candidate | null;
  alternatives: Candidate[];
  confidence: { level: string; sampleCount: number; explanation: string[] };
}

/**
 * COST DETAILS — shows the cost frozen into this estimate, where it came from,
 * and every alternative observation that actually exists. Lets the estimator
 * enter a supplier price.
 */
export function CostDetailsDialog({
  open,
  onOpenChange,
  costItemId,
  unit,
  projectId,
  frozen,
  override,
  canEdit,
  canSaveToCatalog,
  onSave,
  title,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  costItemId: string | null | undefined;
  unit: string;
  projectId?: string;
  frozen: PriceResolution | null | undefined;
  override: number | null | undefined;
  canEdit: boolean;
  canSaveToCatalog: boolean;
  onSave?: (unitCost: number | null, opts: { saveToCompanyCatalog: boolean; applyToProject: boolean }) => Promise<void>;
  title: string;
}) {
  const [details, setDetails] = useState<Details | null>(null);
  const [loading, setLoading] = useState(false);
  const [price, setPrice] = useState<string>(override !== null && override !== undefined ? String(override) : "");
  const [saveCatalog, setSaveCatalog] = useState(false);
  const [applyProject, setApplyProject] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !costItemId) return;
    const ctrl = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on open
    setLoading(true);
    fetch(`/api/price-details?item=${costItemId}&unit=${encodeURIComponent(unit)}${projectId ? `&project=${projectId}` : ""}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setDetails(d))
      .catch(() => {})
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [open, costItemId, unit, projectId]);

  const current = override !== null && override !== undefined
    ? { price: override, source: "Entered by estimator for this estimate", date: null as string | null, region: null as string | null, demo: false }
    : frozen?.status === "RESOLVED"
      ? { price: frozen.unitCost!, source: frozen.sourceName ?? frozen.sourceType ?? "—", date: frozen.observedAt ?? null, region: frozen.regionName ?? null, demo: !!frozen.isDemo }
      : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Cost details</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        <div className="rounded-xl border bg-steel/50 p-4">
          <div className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Current cost used in this estimate</div>
          {current ? (
            <>
              <div className="mt-1 flex items-center gap-2">
                <span className="font-display text-3xl font-extrabold text-navy tabular">{unitMoney(current.price)}</span>
                <span className="text-sm text-muted-foreground">/ {unit}</span>
                {current.demo && <DemoBadge />}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <div><dt className="text-xs text-muted-foreground">Source</dt><dd className="font-medium">{current.source}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Date</dt><dd>{current.date ? date(current.date) : "—"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Region</dt><dd>{current.region ?? "—"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Confidence</dt><dd><ConfidenceBadge level={details?.confidence.level ?? frozen?.confidence} /></dd></div>
              </dl>
              {frozen?.tier && !override && <p className="mt-2 text-xs text-muted-foreground">Selected by the price-selection engine as: {frozen.note}</p>}
            </>
          ) : (
            <div className="mt-1 text-lg font-bold text-amber-700">PRICE REQUIRED</div>
          )}
        </div>

        {costItemId && (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Alternatives on file</h3>
              {details && <span className="text-xs text-muted-foreground">{details.confidence.sampleCount} non-demo observation{details.confidence.sampleCount === 1 ? "" : "s"}</span>}
            </div>
            {loading && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading…</div>}
            {details && [details.selected, ...details.alternatives].filter(Boolean).length === 0 && (
              <p className="text-sm text-muted-foreground">No other prices are stored for this item yet.</p>
            )}
            <ul className="space-y-1.5">
              {details &&
                [details.selected, ...details.alternatives].filter((c): c is Candidate => !!c).map((c) => (
                  <li key={c.id} className="flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 font-medium">
                        {c.sourceName}
                        {c.isDemo && <DemoBadge />}
                        {c === details.selected && <span className="rounded bg-emerald-100 px-1.5 text-[10px] font-bold text-emerald-800">CURRENT CATALOG PICK</span>}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {c.sourceType.replace(/_/g, " ").toLowerCase()} · {date(c.observedAt)}
                        {c.regionName ? ` · ${c.regionName}` : ""}
                        {c.postalCode ? ` · ${c.postalCode}` : ""}
                        {c.verified ? " · verified" : ""}
                        {c.tierLabel ? ` · ${c.tierLabel}` : ""}
                      </div>
                      {c.excludedReason && <div className="text-xs text-amber-700">Not eligible: {c.excludedReason}</div>}
                    </div>
                    <div className="text-right font-semibold tabular">
                      {unitMoney(c.convertedPrice ?? c.price)}
                      <div className="text-[10px] font-normal text-muted-foreground">/ {c.convertedPrice !== null ? unit : c.unit}</div>
                    </div>
                  </li>
                ))}
            </ul>
            {details && details.confidence.explanation.length > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">{details.confidence.explanation.join(" · ")}</p>
            )}
          </div>
        )}

        {canEdit && onSave && (
          <form
            className="space-y-3 rounded-xl border p-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              try {
                await onSave(price === "" ? null : Number(price), { saveToCompanyCatalog: saveCatalog, applyToProject: applyProject });
                onOpenChange(false);
              } finally {
                setSaving(false);
              }
            }}
          >
            <Label htmlFor="supplier-price">Enter your price (e.g. supplier quote)</Label>
            <div className="relative">
              <Input id="supplier-price" type="number" step="any" min={0} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Leave empty to use the catalog price" className="pr-16" />
              <span className="absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">/ {unit}</span>
            </div>
            {costItemId && (
              <div className="space-y-2 text-sm">
                <label className="flex items-center gap-2">
                  <Checkbox checked={applyProject} onCheckedChange={(v) => setApplyProject(v === true)} /> Use for this whole project (project override)
                </label>
                <label className={`flex items-center gap-2 ${canSaveToCatalog ? "" : "opacity-50"}`}>
                  <Checkbox checked={saveCatalog} disabled={!canSaveToCatalog} onCheckedChange={(v) => setSaveCatalog(v === true)} /> Save to my Company Cost Catalog
                  {!canSaveToCatalog && <span className="text-xs">(Solo+)</span>}
                </label>
              </div>
            )}
            <Button type="submit" variant="brand" className="w-full" disabled={saving}>
              {saving && <Loader2 className="animate-spin" />} {price === "" ? "Use catalog price" : "Use this price"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
