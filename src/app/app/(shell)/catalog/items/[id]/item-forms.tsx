"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { addCompanyObservationAction, setCompanyCostAction } from "@/lib/actions/catalog";
import { date, unitMoney } from "@/lib/format";

export function ItemForms({ itemId, defaultUnit, company, canEdit, entitled, postalCode }: { itemId: string; defaultUnit: string; company: { unitCost: number; unit: string; vendor: string | null; notes: string | null; updatedAt: Date } | null; canEdit: boolean; entitled: boolean; postalCode: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [cost, setCost] = useState(company ? String(company.unitCost) : "");
  const [unit, setUnit] = useState(company?.unit ?? defaultUnit);
  const [vendor, setVendor] = useState(company?.vendor ?? "");
  const [obs, setObs] = useState({ sourceType: "SUPPLIER", price: "", unit: defaultUnit, sourceName: "", observedAt: new Date().toISOString().slice(0, 10), expirationDate: "", postalCode: postalCode ?? "" });

  if (!entitled)
    return (
      <section className="rounded-2xl border border-dashed bg-white p-4 text-sm">
        <div className="font-semibold">Company Cost Catalog</div>
        <p className="mt-1 text-muted-foreground">Save your own costs and supplier quotes for this item with Solo and above.</p>
        <Button asChild variant="brand" size="sm" className="mt-3"><Link href="/app/settings/subscription">See plans</Link></Button>
      </section>
    );
  return (
    <>
      <section className="rounded-2xl border bg-white p-4">
        <h2 className="text-sm font-semibold">Company cost</h2>
        <p className="text-xs text-muted-foreground">{company ? `Current: ${unitMoney(company.unitCost)}/${company.unit} · updated ${date(company.updatedAt)}` : "Not set — estimates use the next available source."}</p>
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await setCompanyCostAction(itemId, { unitCost: cost === "" ? null : Number(cost), unit, vendor: vendor || null });
              if (!r.ok) toast.error(r.error);
              else { toast.success(cost === "" ? "Company cost removed" : "Company cost saved"); router.refresh(); }
            });
          }}
        >
          <div className="grid grid-cols-[1fr_90px] gap-2">
            <Input type="number" step="any" min={0} value={cost} onChange={(e) => setCost(e.target.value)} placeholder="Your cost" disabled={!canEdit} aria-label="Company unit cost" />
            <Input value={unit} onChange={(e) => setUnit(e.target.value.toUpperCase())} maxLength={12} disabled={!canEdit} aria-label="Unit" />
          </div>
          <Input value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="Vendor (optional)" disabled={!canEdit} />
          {canEdit && <Button type="submit" variant="brand" className="w-full" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Save company cost</Button>}
        </form>
      </section>
      {canEdit && (
        <section className="rounded-2xl border bg-white p-4">
          <h2 className="text-sm font-semibold">Record a price observation</h2>
          <p className="text-xs text-muted-foreground">Supplier quotes, invoices and POs are kept private to your company with full history.</p>
          <form
            className="mt-3 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const r = await addCompanyObservationAction(itemId, { ...obs, sourceType: obs.sourceType as "SUPPLIER", price: Number(obs.price) });
                if (!r.ok) toast.error(r.error);
                else { toast.success("Observation recorded"); setObs({ ...obs, price: "" }); router.refresh(); }
              });
            }}
          >
            <Select value={obs.sourceType} onValueChange={(v) => setObs({ ...obs, sourceType: v })}>
              <SelectTrigger aria-label="Observation source type" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {["SUPPLIER", "INVOICE", "PURCHASE_ORDER", "CONTRACTOR_QUOTE", "SUBCONTRACTOR_QUOTE", "COMPLETED_JOB_ACTUAL", "RETAIL_REFERENCE", "MANUFACTURER"].map((s) => (
                  <SelectItem key={s} value={s}>{s.replace(/_/g, " ").toLowerCase()}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="grid grid-cols-[1fr_90px] gap-2">
              <Input type="number" step="any" min={0} required placeholder="Price" value={obs.price} onChange={(e) => setObs({ ...obs, price: e.target.value })} />
              <Input value={obs.unit} onChange={(e) => setObs({ ...obs, unit: e.target.value.toUpperCase() })} maxLength={12} aria-label="Unit" />
            </div>
            <Input placeholder="Source (e.g. ABC Supply — quote #4411)" value={obs.sourceName} onChange={(e) => setObs({ ...obs, sourceName: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><Label htmlFor="obs-observed" className="text-xs">Observed</Label><Input id="obs-observed" type="date" value={obs.observedAt} onChange={(e) => setObs({ ...obs, observedAt: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="obs-expires" className="text-xs">Expires (quotes)</Label><Input id="obs-expires" type="date" value={obs.expirationDate} onChange={(e) => setObs({ ...obs, expirationDate: e.target.value })} /></div>
            </div>
            <Input placeholder="ZIP" value={obs.postalCode} onChange={(e) => setObs({ ...obs, postalCode: e.target.value })} />
            <Button type="submit" variant="outline" className="w-full" disabled={pending}>Record observation</Button>
          </form>
        </section>
      )}
    </>
  );
}
