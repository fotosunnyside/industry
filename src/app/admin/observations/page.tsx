import Link from "next/link";
import { Button } from "@/components/ui/button";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { SOURCE_TYPES } from "@/lib/engine";
import { setObservationVerificationAction } from "@/lib/actions/admin";
import { date, unitMoney } from "@/lib/format";
import { ActionButton } from "../admin-client";
import { AdminHeader, DataTable, Pager, Pill, STATUS_TONE, qs } from "../ui";

export const metadata = { title: "Price Observations" };
const PAGE = 50;

export default async function ObservationsPage({ searchParams }: PageProps<"/admin/observations">) {
  const user = await requirePlatformAdmin();
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const type = (SOURCE_TYPES as readonly string[]).includes(s("type")) ? s("type") : "";
  const status = ["UNVERIFIED", "VERIFIED", "REJECTED"].includes(s("status")) ? s("status") : "";
  const demo = ["real", "demo"].includes(s("demo")) ? s("demo") : "";
  const page = Math.max(1, Number(s("page")) || 1);
  const rows = await withTenant(user.id, (tx) => tx<{ id: string; costItemId: string; item: string; itemCode: string; price: number; unit: string; sourceType: string; source: string | null; region: string | null; observedAt: Date; verificationStatus: string; isDemo: boolean; createdAt: Date }[]>`
    select o.id, o.cost_item_id, i.name as item, i.item_code, o.price, o.unit, o.source_type, s.name as source, r.code as region, o.observed_at, o.verification_status,
      (o.is_demo or coalesce(s.is_demo, false)) as is_demo, o.created_at
    from pricing_observations o join cost_items i on i.id = o.cost_item_id left join pricing_sources s on s.id = o.source_id left join regions r on r.id = o.region_id
    where o.company_id is null and (${type} = '' or o.source_type = ${type}) and (${status} = '' or o.verification_status = ${status})
      and (${demo} = '' or (${demo} = 'demo') = (o.is_demo or coalesce(s.is_demo, false)))
    order by o.created_at desc limit ${PAGE + 1} offset ${(page - 1) * PAGE}`);
  const href = (patch: Record<string, string | number | null>) => qs("/admin/observations", { type, status, demo, ...patch });
  return (
    <div className="space-y-4">
      <AdminHeader title="Price Observations" description="Every Industry reference price, newest first. Observations are append-only; the only change allowed is verification (verify or reject)." />
      <form className="flex flex-col gap-2 sm:flex-row">
        <select name="type" defaultValue={type} aria-label="Source type" className="h-10 rounded-lg border bg-white px-3 text-sm"><option value="">All source types</option>{SOURCE_TYPES.map((t) => <option key={t} value={t}>{t.toLowerCase().replace(/_/g, " ")}</option>)}</select>
        <select name="status" defaultValue={status} aria-label="Verification" className="h-10 rounded-lg border bg-white px-3 text-sm"><option value="">Any status</option><option value="UNVERIFIED">Unverified</option><option value="VERIFIED">Verified</option><option value="REJECTED">Rejected</option></select>
        <select name="demo" defaultValue={demo} aria-label="Demo" className="h-10 rounded-lg border bg-white px-3 text-sm"><option value="">Real and demo</option><option value="real">Real only</option><option value="demo">Demo only</option></select>
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      <DataTable head={["Item", "Price", "Source", "Region", "Observed", "Status", ""]} minWidth={940} empty={rows.length ? false : "No observations match."}>
        {rows.slice(0, PAGE).map((o) => (
          <tr key={o.id} className={o.verificationStatus === "REJECTED" ? "opacity-50" : ""}>
            <td className="px-3 py-2"><Link href={`/admin/items/${o.costItemId}`} className="font-medium text-navy hover:underline">{o.item}</Link><div className="text-xs text-muted-foreground">{o.itemCode}</div></td>
            <td className="px-3 py-2 tabular">{unitMoney(o.price)}/{o.unit}</td>
            <td className="px-3 py-2 text-xs">{o.source ?? "—"}<div className="text-muted-foreground">{o.sourceType.toLowerCase().replace(/_/g, " ")}</div></td>
            <td className="px-3 py-2 text-xs">{o.region ?? "National"}</td>
            <td className="px-3 py-2 text-xs whitespace-nowrap">{date(o.observedAt)}</td>
            <td className="px-3 py-2">{o.isDemo ? <Pill tone="demo">DEMO</Pill> : <Pill tone={STATUS_TONE[o.verificationStatus]}>{o.verificationStatus}</Pill>}</td>
            <td className="px-3 py-2 text-right whitespace-nowrap">
              {!o.isDemo && o.verificationStatus !== "VERIFIED" && <ActionButton action={setObservationVerificationAction.bind(null, o.id, "VERIFIED")} success="Verified" variant="ghost">Verify</ActionButton>}
              {o.verificationStatus !== "REJECTED" && <ActionButton action={setObservationVerificationAction.bind(null, o.id, "REJECTED")} success="Rejected" variant="ghost" confirmText="Reject this observation?">Reject</ActionButton>}
            </td>
          </tr>
        ))}
      </DataTable>
      <Pager page={page} hasMore={rows.length > PAGE} href={(p) => href({ page: p })} />
    </div>
  );
}
