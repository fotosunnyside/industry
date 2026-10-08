import "server-only";
import type { Tx } from "@/lib/db";

/** Minimum distinct companies before an aggregate may be shown or published (k-anonymity). */
export const MIN_COMPANIES = 3;
export const WINDOW_MONTHS = 12;

export interface ContributionAggregate {
  costItemId: string;
  itemName: string;
  itemCode: string;
  regionId: string | null;
  regionName: string | null;
  unit: string;
  companies: number;
  observations: number;
  median: number;
  p25: number;
  p75: number;
  lastPublishedAt: Date | null;
}

/**
 * Anonymized network prices from companies that opted in to data contribution.
 * Each company's prices for an item are first reduced to that company's median, so
 * one heavy buyer can't dominate; then the median and quartiles are taken across
 * companies. Groups with fewer than MIN_COMPANIES companies are never returned.
 * Must run on the service connection (admin-gated): it reads across tenants.
 */
export async function contributionAggregates(tx: Tx, filter: { costItemId?: string; regionId?: string | null; unit?: string } = {}): Promise<ContributionAggregate[]> {
  return tx<ContributionAggregate[]>`
    with eligible as (
      select o.cost_item_id, o.region_id, o.unit, o.company_id, o.price
      from pricing_observations o
      join company_settings s on s.company_id = o.company_id and s.data_contribution_opt_in
      where o.company_id is not null and not o.is_demo and o.verification_status <> 'REJECTED'
        and o.source_type in ('INVOICE', 'PURCHASE_ORDER', 'COMPLETED_JOB_ACTUAL') and o.price > 0
        and o.observed_at > now() - make_interval(months => ${WINDOW_MONTHS})
        and (${filter.costItemId ?? null}::uuid is null or o.cost_item_id = ${filter.costItemId ?? null}::uuid)
        and (${filter.unit ?? null}::text is null or o.unit = ${filter.unit ?? null}::text)
    ),
    per_company as (
      -- Regional groups and one national group (region_id null) per item and unit.
      select cost_item_id, region_id, unit, company_id, count(*)::int as n, percentile_cont(0.5) within group (order by price) as price
      from eligible where region_id is not null group by cost_item_id, region_id, unit, company_id
      union all
      select cost_item_id, null, unit, company_id, count(*)::int, percentile_cont(0.5) within group (order by price)
      from eligible group by cost_item_id, unit, company_id
    ),
    agg as (
      select cost_item_id, region_id, unit, count(*)::int as companies, sum(n)::int as observations,
        percentile_cont(0.5) within group (order by price) as median,
        percentile_cont(0.25) within group (order by price) as p25,
        percentile_cont(0.75) within group (order by price) as p75
      from per_company group by cost_item_id, region_id, unit
      having count(*) >= ${MIN_COMPANIES}
    )
    select a.cost_item_id, i.name as item_name, i.item_code, a.region_id, r.name as region_name, a.unit, a.companies, a.observations, a.median, a.p25, a.p75,
      (select max(p.created_at) from contribution_publications p where p.cost_item_id = a.cost_item_id and p.region_id is not distinct from a.region_id and p.unit = a.unit) as last_published_at
    from agg a join cost_items i on i.id = a.cost_item_id left join regions r on r.id = a.region_id
    where i.company_id is null
      and (${filter.regionId === undefined}::boolean or a.region_id is not distinct from ${filter.regionId ?? null}::uuid)
    order by a.companies desc, i.name, r.name nulls first
    limit 500`;
}
