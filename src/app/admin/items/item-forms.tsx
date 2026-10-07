"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { COST_TYPES } from "@/lib/engine";
import { addAliasAction, removeAliasAction, saveCostItemAction } from "@/lib/actions/admin";

export interface ItemValues {
  itemCode: string;
  name: string;
  description: string | null;
  costType: string;
  defaultUnit: string;
  divisionId: string | null;
  manufacturer: string | null;
  manufacturerPartNumber: string | null;
  sku: string | null;
  upc: string | null;
  productFamily: string | null;
  material: string | null;
  dimensions: string | null;
  status: string;
}

const sel = "h-10 w-full rounded-lg border bg-white px-3 text-sm";

export function ItemForm({ id, values, divisions }: { id: string | null; values: ItemValues; divisions: { id: string; name: string; code: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const text = (k: keyof ItemValues, label: string, cls = "") => (
    <div className={`space-y-1.5 ${cls}`}>
      <Label htmlFor={k}>{label}</Label>
      <Input id={k} name={k} defaultValue={values[k] ?? ""} />
    </div>
  );
  return (
    <form
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      action={(fd) =>
        start(async () => {
          const res = await saveCostItemAction(id, fd);
          if (!res.ok) toast.error(res.error);
          else {
            toast.success("Item saved");
            if (!id && res.data) router.push(`/admin/items/${res.data.id}`);
            else router.refresh();
          }
        })
      }
    >
      {text("itemCode", "Item code")}
      {text("name", "Name", "lg:col-span-2")}
      <div className="space-y-1.5">
        <Label htmlFor="costType">Cost type</Label>
        <select id="costType" name="costType" defaultValue={values.costType} className={sel}>{COST_TYPES.map((t) => <option key={t} value={t}>{t.toLowerCase()}</option>)}</select>
      </div>
      {text("defaultUnit", "Default unit")}
      <div className="space-y-1.5">
        <Label htmlFor="divisionId">Division</Label>
        <select id="divisionId" name="divisionId" defaultValue={values.divisionId ?? ""} className={sel}>
          <option value="">—</option>
          {divisions.map((d) => <option key={d.id} value={d.id}>{d.code} · {d.name}</option>)}
        </select>
      </div>
      {text("manufacturer", "Manufacturer")}
      {text("manufacturerPartNumber", "Manufacturer part #")}
      {text("sku", "SKU")}
      {text("upc", "UPC")}
      {text("productFamily", "Product family")}
      {text("material", "Material")}
      {text("dimensions", "Dimensions")}
      <div className="space-y-1.5">
        <Label htmlFor="status">Status</Label>
        <select id="status" name="status" defaultValue={values.status} className={sel}>{["ACTIVE", "DRAFT", "IN_REVIEW", "DEPRECATED"].map((s) => <option key={s} value={s}>{s.replace("_", " ").toLowerCase()}</option>)}</select>
      </div>
      <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
        <Label htmlFor="description">Description</Label>
        <Textarea id="description" name="description" rows={2} defaultValue={values.description ?? ""} />
      </div>
      <div className="sm:col-span-2 lg:col-span-3">
        <Button type="submit" variant="brand" disabled={pending}>{pending && <Loader2 className="size-4 animate-spin" />} {id ? "Save item" : "Create item"}</Button>
      </div>
    </form>
  );
}

export function AliasEditor({ itemId, aliases }: { itemId: string; aliases: { id: string; alias: string; source: string | null }[] }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? "Failed");
      else {
        after?.();
        router.refresh();
      }
    });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {aliases.length === 0 && <span className="text-sm text-muted-foreground">No aliases yet.</span>}
        {aliases.map((a) => (
          <span key={a.id} className="inline-flex items-center gap-1 rounded-full border bg-white py-0.5 pr-1 pl-2.5 text-sm">
            {a.alias}
            <button type="button" aria-label={`Remove alias ${a.alias}`} disabled={pending} onClick={() => act(() => removeAliasAction(a.id))} className="rounded-full p-0.5 hover:bg-steel"><X className="size-3" /></button>
          </span>
        ))}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); act(() => addAliasAction(itemId, value), () => setValue("")); }}>
        <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Add an alias (e.g. 2x4 stud, OSB 7/16)" aria-label="New alias" />
        <Button type="submit" variant="outline" disabled={pending || value.trim().length < 2}>Add</Button>
      </form>
    </div>
  );
}
