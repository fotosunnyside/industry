import { requirePlatformAdmin } from "@/lib/auth/context";
import { withService } from "@/lib/db";
import { contributionAggregates, MIN_COMPANIES, WINDOW_MONTHS } from "@/lib/data/contributions";
import { publishContributionAction } from "@/lib/actions/admin";
import { date, unitMoney } from "@/lib/format";
import { ActionButton } from "../admin-client";
import { AdminHeader, DataTable, Metric } from "../ui";

export const metadata = { title: "Contributor Network" };

export default async function ContributionsPage() {
  await requirePlatformAdmin();
  // Reads across tenants (only opted-in companies, only aggregates of ≥3 companies); admin-gated above.
  const { rows, stats } = await withService(async (tx) => ({
    rows: await contributionAggregates(tx),
    stats: (await tx<{ optedIn: number; contributing: number; prices: number }[]>`
      select (select count(*)::int from company_settings where data_contribution_opt_in) as opted_in,
        (select count(distinct o.company_id)::int from pricing_observations o join company_settings s on s.company_id = o.company_id and s.data_contribution_opt_in
          where o.source_type in ('INVOICE', 'PURCHASE_ORDER', 'COMPLETED_JOB_ACTUAL') and not o.is_demo and o.observed_at > now() - make_interval(months => ${WINDOW_MONTHS})) as contributing,
        (select count(*)::int from pricing_observations o join company_settings s on s.company_id = o.company_id and s.data_contribution_opt_in
          where o.source_type in ('INVOICE', 'PURCHASE_ORDER', 'COMPLETED_JOB_ACTUAL') and not o.is_demo and o.observed_at > now() - make_interval(months => ${WINDOW_MONTHS})) as prices`)[0],
  }));
  return (
    <div className="space-y-6">
      <AdminHeader
        title="Contributor Network"
        description={`Your proprietary price data: real invoice prices from companies that opted in, combined anonymously. An item appears only when at least ${MIN_COMPANIES} different companies bought it in the last ${WINDOW_MONTHS} months. Each company counts once (its own median), and no company names are shown or stored with published prices.`}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Metric label="Companies opted in" value={stats.optedIn} />
        <Metric label="Contributing invoice prices" value={stats.contributing} hint="companies with prices in the window" />
        <Metric label="Contributed prices" value={stats.prices} />
      </div>
      <DataTable head={["Item", "Region", "Companies", "Prices", "Median", "P25 – P75", "Last published", ""]} minWidth={940} empty={rows.length ? false : `Nothing to publish yet. Items appear once ${MIN_COMPANIES} or more opted-in companies have confirmed invoices for them.`}>
        {rows.map((r) => (
          <tr key={`${r.costItemId}-${r.regionId}-${r.unit}`}>
            <td className="px-3 py-2"><div className="font-medium">{r.itemName}</div><div className="text-xs text-muted-foreground">{r.itemCode}</div></td>
            <td className="px-3 py-2 text-xs">{r.regionName ?? "National"}</td>
            <td className="px-3 py-2 tabular">{r.companies}</td>
            <td className="px-3 py-2 tabular">{r.observations}</td>
            <td className="px-3 py-2 font-semibold tabular">{unitMoney(r.median)}/{r.unit}</td>
            <td className="px-3 py-2 text-xs tabular">{unitMoney(r.p25)} – {unitMoney(r.p75)}</td>
            <td className="px-3 py-2 text-xs">{r.lastPublishedAt ? date(r.lastPublishedAt) : "Never"}</td>
            <td className="px-3 py-2 text-right">
              <ActionButton action={publishContributionAction.bind(null, r.costItemId, r.regionId, r.unit)} variant="brand" success="Published as Industry reference">Publish</ActionButton>
            </td>
          </tr>
        ))}
      </DataTable>
    </div>
  );
}
