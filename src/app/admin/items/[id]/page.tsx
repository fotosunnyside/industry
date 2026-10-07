import Link from "next/link";
import { notFound } from "next/navigation";
import { PriceHistoryChart } from "@/components/charts/charts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { computeConfidence, convertUnitPrice, percentile, type SourceType } from "@/lib/engine";
import { addObservationAction, setObservationVerificationAction } from "@/lib/actions/admin";
import { date, unitMoney } from "@/lib/format";
import { ActionButton, ActionForm } from "../../admin-client";
import { AdminHeader, DataTable, Panel, Pill, STATUS_TONE } from "../../ui";
import { AliasEditor, ItemForm, type ItemValues } from "../item-forms";

export const metadata = { title: "Item" };

export default async function AdminItem({ params }: PageProps<"/admin/items/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const user = await requirePlatformAdmin();
  const data = await withTenant(user.id, async (tx) => {
    const [item] = await tx<(ItemValues & { id: string })[]>`
      select id, item_code, name, description, cost_type, default_unit, division_id, manufacturer, manufacturer_part_number, sku, upc, product_family, material, dimensions, status
      from cost_items where id = ${id} and company_id is null`;
    if (!item) return null;
    const [divisions, aliases, observations, sources, regions, usedBy] = await Promise.all([
      tx<{ id: string; name: string; code: string }[]>`select id, name, code from catalog_divisions order by display_order, code`,
      tx<{ id: string; alias: string; source: string | null }[]>`select id, alias, source from cost_item_aliases where cost_item_id = ${id} order by alias`,
      tx<{ id: string; price: number; unit: string; sourceType: SourceType; sourceName: string | null; observedAt: Date; verificationStatus: string; isDemo: boolean; region: string | null; postalCode: string | null; sampleCount: number; importId: string | null }[]>`
        select o.id, o.price, o.unit, o.source_type, s.name as source_name, o.observed_at, o.verification_status, (o.is_demo or coalesce(s.is_demo, false)) as is_demo,
               r.code as region, o.postal_code, o.sample_count, o.import_id
        from pricing_observations o left join pricing_sources s on s.id = o.source_id left join regions r on r.id = o.region_id
        where o.cost_item_id = ${id} and o.company_id is null order by o.observed_at desc limit 200`,
      tx<{ id: string; name: string; sourceType: string; isDemo: boolean }[]>`select id, name, source_type, is_demo from pricing_sources where company_id is null order by is_demo, name`,
      tx<{ id: string; code: string; name: string }[]>`select id, code, name from regions order by kind, code`,
      tx<{ id: string; code: string; name: string }[]>`
        select distinct on (a.lineage_id) a.id, a.code, a.name from assembly_components c join assemblies a on a.id = c.assembly_id
        where c.cost_item_id = ${id} and a.company_id is null and a.is_current order by a.lineage_id limit 50`,
    ]);
    return { item, divisions, aliases, observations, sources, regions, usedBy };
  });
  if (!data) notFound();
  const { item } = data;
  const real = data.observations.filter((o) => !o.isDemo && o.sourceType !== "DEMO" && o.verificationStatus !== "REJECTED");
  const prices = real.map((o) => convertUnitPrice(o.price, o.unit, item.defaultUnit)).filter((p): p is number => p !== null);
  const conf = computeConfidence(real.map((o) => ({ price: o.price, sourceType: o.sourceType, observedAt: o.observedAt, verified: o.verificationStatus === "VERIFIED", isDemo: o.isDemo, geography: "NATIONAL" as const })));
  const groups = [...new Set(data.observations.map((o) => (o.isDemo ? "Demo" : o.sourceType === "SUPPLIER" ? "Supplier" : o.sourceType.includes("QUOTE") ? "Quotes" : "Reference")))];
  const points = data.observations
    .filter((o) => o.verificationStatus !== "REJECTED")
    .map((o) => ({ t: new Date(o.observedAt).getTime(), price: convertUnitPrice(o.price, o.unit, item.defaultUnit) ?? o.price, group: o.isDemo ? "Demo" : o.sourceType === "SUPPLIER" ? "Supplier" : o.sourceType.includes("QUOTE") ? "Quotes" : "Reference", source: o.sourceName ?? o.sourceType }));
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-6">
      <div className="text-sm"><Link href="/admin/items" className="text-muted-foreground hover:underline">← Products & Materials</Link></div>
      <AdminHeader title={item.name} description={<>{item.itemCode} · {item.costType.toLowerCase()} · per {item.defaultUnit} · <Pill tone={STATUS_TONE[item.status]}>{item.status}</Pill></>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-2xl border bg-white p-4"><div className="text-xs text-muted-foreground">Real observations</div><div className="font-display text-2xl font-bold text-navy">{real.length}</div></div>
        <div className="rounded-2xl border bg-white p-4"><div className="text-xs text-muted-foreground">Median (real)</div><div className="font-display text-2xl font-bold text-navy">{prices.length >= 3 ? unitMoney(percentile(prices, 50)) : "—"}</div><div className="text-xs text-muted-foreground">{prices.length >= 3 ? `P25 ${unitMoney(percentile(prices, 25))} · P75 ${unitMoney(percentile(prices, 75))}` : "Needs ≥3 real observations"}</div></div>
        <div className="rounded-2xl border bg-white p-4"><div className="text-xs text-muted-foreground">Confidence</div><div className="font-display text-lg font-bold text-navy">{conf.level.replace("_", " ").toLowerCase()}</div><div className="text-xs text-muted-foreground">{conf.explanation[0]}</div></div>
        <div className="rounded-2xl border bg-white p-4"><div className="text-xs text-muted-foreground">Used by assemblies</div><div className="font-display text-2xl font-bold text-navy">{data.usedBy.length}</div></div>
      </div>
      <Panel title="Item details"><ItemForm id={item.id} values={item} divisions={data.divisions} /></Panel>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel title="Aliases" description="Alternative names used by search and import matching."><AliasEditor itemId={item.id} aliases={data.aliases} /></Panel>
        <Panel title={`Price history (per ${item.defaultUnit})`}><PriceHistoryChart points={points} unit={item.defaultUnit} groups={groups} /></Panel>
      </div>
      <Panel title="Add a price observation" description="Observations are append-only: to correct a price, reject the wrong one and add a new one. Every observation needs a source.">
        <ActionForm action={addObservationAction.bind(null, item.id)} success="Observation added" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5"><Label htmlFor="price">Price</Label><Input id="price" name="price" type="number" step="0.0001" min={0} required /></div>
          <div className="space-y-1.5"><Label htmlFor="unit">Unit</Label><Input id="unit" name="unit" defaultValue={item.defaultUnit} required /></div>
          <div className="space-y-1.5 lg:col-span-2"><Label htmlFor="sourceId">Source</Label>
            <select id="sourceId" name="sourceId" required className="h-10 w-full rounded-lg border bg-white px-3 text-sm">
              <option value="">Choose a source…</option>
              {data.sources.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.sourceType.toLowerCase().replace(/_/g, " ")}){s.isDemo ? " — DEMO" : ""}</option>)}
            </select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="observedAt">Observed date</Label><Input id="observedAt" name="observedAt" type="date" defaultValue={today} max={today} required /></div>
          <div className="space-y-1.5"><Label htmlFor="regionId">Region</Label>
            <select id="regionId" name="regionId" className="h-10 w-full rounded-lg border bg-white px-3 text-sm"><option value="">National / unknown</option>{data.regions.map((r) => <option key={r.id} value={r.id}>{r.code} · {r.name}</option>)}</select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="postalCode">ZIP</Label><Input id="postalCode" name="postalCode" /></div>
          <div className="space-y-1.5"><Label htmlFor="sampleCount">Sample count</Label><Input id="sampleCount" name="sampleCount" type="number" min={1} defaultValue={1} /></div>
          <div className="space-y-1.5"><Label htmlFor="verificationStatus">Verification</Label>
            <select id="verificationStatus" name="verificationStatus" className="h-10 w-full rounded-lg border bg-white px-3 text-sm"><option value="UNVERIFIED">Unverified</option><option value="VERIFIED">Verified</option></select>
          </div>
          <div className="space-y-1.5 lg:col-span-2"><Label htmlFor="notes">Notes</Label><Input id="notes" name="notes" /></div>
          <div className="flex items-end"><Button type="submit" variant="brand">Add observation</Button></div>
        </ActionForm>
      </Panel>
      <Panel title="Observations">
        <DataTable head={["Date", "Price", "Source", "Region", "Samples", "Status", ""]} minWidth={760} empty={data.observations.length ? false : "No observations."}>
          {data.observations.map((o) => (
            <tr key={o.id} className={o.verificationStatus === "REJECTED" ? "opacity-50" : ""}>
              <td className="px-3 py-2 whitespace-nowrap">{date(o.observedAt)}</td>
              <td className="px-3 py-2 tabular">{unitMoney(o.price)}/{o.unit}</td>
              <td className="px-3 py-2 text-xs">{o.sourceName ?? "—"}<div className="text-muted-foreground">{o.sourceType.toLowerCase().replace(/_/g, " ")}{o.importId ? " · imported" : ""}</div></td>
              <td className="px-3 py-2 text-xs">{o.region ?? o.postalCode ?? "National"}</td>
              <td className="px-3 py-2 tabular">{o.sampleCount}</td>
              <td className="px-3 py-2">{o.isDemo ? <Pill tone="demo">DEMO</Pill> : <Pill tone={STATUS_TONE[o.verificationStatus]}>{o.verificationStatus}</Pill>}</td>
              <td className="px-3 py-2 text-right whitespace-nowrap">
                {!o.isDemo && o.verificationStatus !== "VERIFIED" && <ActionButton action={setObservationVerificationAction.bind(null, o.id, "VERIFIED")} success="Verified" size="sm" variant="ghost">Verify</ActionButton>}
                {o.verificationStatus !== "REJECTED" && <ActionButton action={setObservationVerificationAction.bind(null, o.id, "REJECTED")} success="Rejected" size="sm" variant="ghost" confirmText="Reject this observation? It will be excluded from ranges and pricing.">Reject</ActionButton>}
              </td>
            </tr>
          ))}
        </DataTable>
      </Panel>
      {data.usedBy.length > 0 && (
        <Panel title="Used by">
          <div className="flex flex-wrap gap-2 text-sm">{data.usedBy.map((a) => <Link key={a.id} href={`/admin/assemblies/${a.id}`} className="rounded-full border px-3 py-1 hover:bg-steel">{a.name}</Link>)}</div>
        </Panel>
      )}
    </div>
  );
}
