import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { setMissingItemStatusAction } from "@/lib/actions/admin";
import { date } from "@/lib/format";
import { tradeLabel } from "@/lib/trades";
import { ActionButton } from "../admin-client";
import { AdminHeader, DataTable, Panel, Pill, STATUS_TONE, qs } from "../ui";

export const metadata = { title: "Missing Items" };

export default async function MissingPage({ searchParams }: PageProps<"/admin/missing">) {
  const user = await requirePlatformAdmin();
  const sp = await searchParams;
  const status = ["OPEN", "PLANNED", "ADDED", "DISMISSED"].includes(String(sp.status)) ? String(sp.status) : "OPEN";
  const d = await withTenant(user.id, async (tx) => ({
    requests: await tx<{ normalizedQuery: string; example: string; requests: number; companies: number; customCreated: number; trade: string | null; last: Date }[]>`
      select normalized_query, min(query) as example, count(*)::int as requests, count(distinct company_id)::int as companies,
        count(*) filter (where custom_item_created)::int as custom_created, mode() within group (order by trade_key) as trade, max(created_at) as last
      from catalog_missing_item_requests where status = ${status}
      group by normalized_query order by companies desc, requests desc, last desc limit 100`,
    zeroResults: await tx<{ query: string; searches: number; companies: number; last: Date }[]>`
      select lower(trim(query)) as query, count(*)::int as searches, count(distinct company_id)::int as companies, max(created_at) as last
      from catalog_search_events where result_count = 0 and length(trim(query)) >= 3 and created_at > now() - interval '90 days'
      group by 1 order by companies desc, searches desc limit 30`,
  }));
  return (
    <div className="space-y-6">
      <AdminHeader title="Missing Items" description="What contractors looked for and couldn't find, ranked by how many companies asked. Counts are real requests — custom items companies created while waiting are counted too." />
      <div className="flex flex-wrap gap-2 text-sm">
        {["OPEN", "PLANNED", "ADDED", "DISMISSED"].map((s) => (
          <Link key={s} href={qs("/admin/missing", { status: s })} className={`rounded-full border px-3 py-1 ${status === s ? "bg-navy text-white" : "bg-white"}`}>{s.toLowerCase()}</Link>
        ))}
      </div>
      <DataTable head={["Request", "Trade", "Companies", "Requests", "Custom items created", "Last asked", ""]} minWidth={900} empty={d.requests.length ? false : `No ${status.toLowerCase()} requests.`}>
        {d.requests.map((r) => (
          <tr key={r.normalizedQuery}>
            <td className="px-3 py-2 font-medium">{r.example}</td>
            <td className="px-3 py-2 text-xs">{r.trade ? tradeLabel(r.trade) : "—"}</td>
            <td className="px-3 py-2 font-semibold tabular">{r.companies}</td>
            <td className="px-3 py-2 tabular">{r.requests}</td>
            <td className="px-3 py-2 tabular">{r.customCreated}</td>
            <td className="px-3 py-2 text-xs whitespace-nowrap">{date(r.last)}</td>
            <td className="px-3 py-2 text-right whitespace-nowrap">
              <Pill tone={STATUS_TONE[status]}>{status.toLowerCase()}</Pill>
              {status !== "PLANNED" && <ActionButton action={setMissingItemStatusAction.bind(null, r.normalizedQuery, "PLANNED")} variant="ghost" success="Marked planned">Plan</ActionButton>}
              {status !== "ADDED" && <ActionButton action={setMissingItemStatusAction.bind(null, r.normalizedQuery, "ADDED")} variant="ghost" success="Marked added">Added</ActionButton>}
              {status !== "DISMISSED" && <ActionButton action={setMissingItemStatusAction.bind(null, r.normalizedQuery, "DISMISSED")} variant="ghost" success="Dismissed">Dismiss</ActionButton>}
            </td>
          </tr>
        ))}
      </DataTable>
      <Panel title="Searches with no results (last 90 days)" description="Catalog and picker searches that returned nothing. Add aliases or items for the common ones.">
        <DataTable head={["Search", "Companies", "Searches", "Last"]} minWidth={480} empty={d.zeroResults.length ? false : "No zero-result searches."}>
          {d.zeroResults.map((z) => (
            <tr key={z.query}><td className="px-3 py-2">{z.query}</td><td className="px-3 py-2 tabular">{z.companies}</td><td className="px-3 py-2 tabular">{z.searches}</td><td className="px-3 py-2 text-xs">{date(z.last)}</td></tr>
          ))}
        </DataTable>
      </Panel>
    </div>
  );
}
