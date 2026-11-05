"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createCustomItemAction, importCompanyCostsAction, type ImportResult } from "@/lib/actions/catalog";
import { COST_TYPES } from "@/lib/engine";
import { TRADES } from "@/lib/trades";

export function CatalogActions({ canEdit, initialQuery, createOnly }: { canEdit: boolean; initialQuery?: string; createOnly?: boolean }) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [pending, start] = useTransition();
  const [costType, setCostType] = useState("MATERIAL");
  const [trade, setTrade] = useState("general");
  const [result, setResult] = useState<ImportResult | null>(null);
  if (!canEdit) return null;
  return (
    <>
      {!createOnly && <Button variant="outline" onClick={() => { setResult(null); setImportOpen(true); }}><Upload /> Import CSV</Button>}
      <Button variant="brand" onClick={() => setCreateOpen(true)}><Plus /> Custom item</Button>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create custom cost item</DialogTitle>
            <DialogDescription>Private to your company. Only your team sees it.</DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3 sm:grid-cols-2"
            action={(fd) => {
              fd.set("costType", costType);
              fd.set("tradeKey", trade);
              if (initialQuery) fd.set("fromSearch", initialQuery);
              start(async () => {
                const r = await createCustomItemAction(fd);
                if (!r.ok) toast.error(r.error);
                else {
                  setCreateOpen(false);
                  router.push(`/app/catalog/items/${r.data!.id}`);
                }
              });
            }}
          >
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="ci-name">Name</Label><Input id="ci-name" name="name" required defaultValue={initialQuery} /></div>
            <div className="space-y-1.5">
              <Label>Cost type</Label>
              <Select value={costType} onValueChange={setCostType}>
                <SelectTrigger aria-label="Cost type" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{COST_TYPES.map((c) => <SelectItem key={c} value={c}>{c.toLowerCase()}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Division</Label>
              <Select value={trade} onValueChange={setTrade}>
                <SelectTrigger aria-label="Division" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{TRADES.map((t) => <SelectItem key={t.key} value={t.key}>{t.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5"><Label htmlFor="ci-unit">Unit</Label><Input id="ci-unit" name="unit" required defaultValue="EA" maxLength={12} /></div>
            <div className="space-y-1.5"><Label htmlFor="ci-cost">Your cost (optional)</Label><Input id="ci-cost" name="unitCost" type="number" step="any" min={0} placeholder="PRICE REQUIRED if empty" /></div>
            <div className="space-y-1.5"><Label htmlFor="ci-vendor">Vendor</Label><Input id="ci-vendor" name="vendor" /></div>
            <div className="space-y-1.5"><Label htmlFor="ci-mfr">Manufacturer</Label><Input id="ci-mfr" name="manufacturer" /></div>
            <div className="space-y-1.5"><Label htmlFor="ci-mpn">Mfr part number</Label><Input id="ci-mpn" name="manufacturerPartNumber" /></div>
            <div className="space-y-1.5"><Label htmlFor="ci-sku">SKU</Label><Input id="ci-sku" name="sku" /></div>
            <Button type="submit" variant="brand" className="sm:col-span-2" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Create item</Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Import company costs (CSV)</DialogTitle>
            <DialogDescription>Columns: <code>item_code</code> or <code>name</code>, <code>unit_cost</code>, <code>unit</code>, <code>vendor</code>, <code>notes</code>. Rows that don&apos;t match a catalog item are listed — nothing is guessed or merged.</DialogDescription>
          </DialogHeader>
          <form
            action={(fd) =>
              start(async () => {
                const r = await importCompanyCostsAction(fd);
                if (!r.ok) toast.error(r.error);
                else {
                  setResult(r.data!);
                  router.refresh();
                }
              })
            }
            className="space-y-3"
          >
            <Input type="file" name="file" accept=".csv,text/csv" required />
            <Button type="submit" variant="brand" className="w-full" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Import</Button>
          </form>
          {result && (
            <div className="space-y-1 rounded-lg bg-steel/60 p-3 text-sm">
              <div><strong>{result.created}</strong> new company costs · <strong>{result.updated}</strong> updated · <strong>{result.skipped.length}</strong> skipped</div>
              {result.skipped.slice(0, 8).map((s) => <div key={s.row} className="text-xs text-muted-foreground">Row {s.row}: {s.reason}</div>)}
              {result.skipped.length > 8 && <div className="text-xs text-muted-foreground">…and {result.skipped.length - 8} more</div>}
            </div>
          )}
          <a href="/api/catalog/export" className="text-xs text-muted-foreground underline">Download your current company costs as a template</a>
        </DialogContent>
      </Dialog>
    </>
  );
}
