import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { date } from "@/lib/format";
import { TRADES, tradeLabel } from "@/lib/trades";
import { AdminHeader, DataTable, Pager, Pill, STATUS_TONE, qs } from "../ui";

export const metadata = { title: "Assemblies" };
const PAGE = 50;
const STATUSES = ["DRAFT", "IN_REVIEW", "VERIFIED", "PUBLISHED", "DEPRECATED"];

export default async function AdminAssemblies({ searchParams }: PageProps<"/admin/assemblies">) {
  const user = await requirePlatformAdmin();
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const q = s("q").trim().slice(0, 100);
  const status = STATUSES.includes(s("status")) ? s("status") : "";
  const trade = TRADES.some((t) => t.key === s("trade")) ? s("trade") : "";
  const page = Math.max(1, Number(s("page")) || 1);
  const like = `%${q.replace(/[%_]/g, "")}%`;
  const { rows, counts } = await withTenant(user.id, async (tx) => ({
    // Latest version per lineage, so drafts of published assemblies show up for review.
    rows: await tx<{ id: string; code: string; name: string; tradeKey: string; estimateUnit: string; version: number; status: string; isCurrent: boolean; components: number; updatedAt: Date; usedIn: number }[]>`
      select * from (
        select distinct on (a.lineage_id) a.id, a.code, a.name, a.trade_key, a.estimate_unit, a.version, a.status, a.is_current, a.updated_at,
          (select count(*)::int from assembly_components c where c.assembly_id = a.id) as components,
          (select count(*)::int from estimate_assemblies ea where ea.assembly_lineage_id = a.lineage_id) as used_in
        from assemblies a where a.company_id is null
        order by a.lineage_id, a.version desc
      ) x
      where (${status} = '' or x.status = ${status}) and (${trade} = '' or x.trade_key = ${trade}) and (${q} = '' or x.name ilike ${like} or x.code ilike ${like})
      order by x.trade_key, x.code limit ${PAGE + 1} offset ${(page - 1) * PAGE}`,
    counts: await tx<{ status: string; n: number }[]>`
      select status, count(*)::int as n from (select distinct on (lineage_id) status from assemblies where company_id is null order by lineage_id, version desc) x group by status`,
  }));
  const href = (patch: Record<string, string | number | null>) => qs("/admin/assemblies", { q, status, trade, ...patch });
  return (
    <div className="space-y-4">
      <AdminHeader
        title="Assemblies"
        description="Industry assemblies move DRAFT → IN REVIEW → VERIFIED → PUBLISHED. Only published versions are visible to companies; editing a published assembly creates a new version and existing estimates keep their snapshots."
        actions={<Button asChild variant="brand"><Link href="/admin/assemblies/new"><Plus className="size-4" /> New assembly</Link></Button>}
      />
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href={href({ status: null, page: null })} className={`rounded-full border px-3 py-1 ${!status ? "bg-navy text-white" : "bg-white"}`}>All</Link>
        {STATUSES.map((st) => (
          <Link key={st} href={href({ status: st, page: null })} className={`rounded-full border px-3 py-1 ${status === st ? "bg-navy text-white" : "bg-white"}`}>
            {st.replace("_", " ").toLowerCase()} <span className="tabular opacity-70">{counts.find((c) => c.status === st)?.n ?? 0}</span>
          </Link>
        ))}
      </div>
      <form className="flex flex-col gap-2 sm:flex-row">
        <input type="hidden" name="status" value={status} />
        <input name="q" defaultValue={q} placeholder="Search name or code" aria-label="Search assemblies" className="h-10 flex-1 rounded-lg border bg-white px-3 text-sm" />
        <select name="trade" defaultValue={trade} aria-label="Trade" className="h-10 rounded-lg border bg-white px-3 text-sm">
          <option value="">All trades</option>
          {TRADES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      <DataTable head={["Assembly", "Trade", "Unit", "Version", "Status", "Components", "Used in estimates", "Updated"]} minWidth={860} empty={rows.length ? false : "No assemblies match."}>
        {rows.slice(0, PAGE).map((r) => (
          <tr key={r.id} className="hover:bg-steel/30">
            <td className="px-3 py-2"><Link href={`/admin/assemblies/${r.id}`} className="font-medium text-navy hover:underline">{r.name}</Link><div className="text-xs text-muted-foreground">{r.code}</div></td>
            <td className="px-3 py-2 text-xs">{tradeLabel(r.tradeKey)}</td>
            <td className="px-3 py-2 text-xs">{r.estimateUnit}</td>
            <td className="px-3 py-2 tabular">v{r.version}{!r.isCurrent && r.status !== "DEPRECATED" && <div className="text-[11px] text-muted-foreground">pending</div>}</td>
            <td className="px-3 py-2"><Pill tone={STATUS_TONE[r.status]}>{r.status.replace("_", " ")}</Pill></td>
            <td className="px-3 py-2 tabular">{r.components}</td>
            <td className="px-3 py-2 tabular">{r.usedIn}</td>
            <td className="px-3 py-2 text-xs whitespace-nowrap">{date(r.updatedAt)}</td>
          </tr>
        ))}
      </DataTable>
      <Pager page={page} hasMore={rows.length > PAGE} href={(p) => href({ page: p })} />
    </div>
  );
}
