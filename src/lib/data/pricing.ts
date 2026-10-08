import "server-only";
import type { Tx } from "@/lib/db";
import {
  selectPrice,
  type LaborRateResolution,
  type PriceCandidate,
  type PriceSelection,
  type PriceTier,
  type ProductivityResolution,
  type SourceType,
} from "@/lib/engine";

export interface PricingContext {
  companyId: string;
  projectId?: string | null;
  postalCode?: string | null;
  regionId?: string | null;
  allowDemo: boolean;
  tierOrder?: PriceTier[] | null;
  supplierMaxAgeDays?: number;
  actualMaxAgeDays?: number;
}

interface ObservationRow {
  id: string;
  costItemId: string;
  companyId: string | null;
  sourceType: SourceType;
  sourceName: string | null;
  price: number;
  unit: string;
  regionId: string | null;
  regionName: string | null;
  postalCode: string | null;
  observedAt: Date;
  effectiveDate: string | null;
  expirationDate: string | null;
  verificationStatus: string;
  isDemo: boolean;
  sampleCount: number;
}

/** Loads every price candidate visible to the company for a set of cost items (RLS-scoped). */
export async function loadPriceCandidates(
  tx: Tx,
  costItemIds: string[],
  ctx: PricingContext,
): Promise<Map<string, PriceCandidate[]>> {
  const out = new Map<string, PriceCandidate[]>();
  if (costItemIds.length === 0) return out;
  const push = (id: string, c: PriceCandidate) => {
    const list = out.get(id) ?? [];
    list.push(c);
    out.set(id, list);
  };

  if (ctx.projectId) {
    const overrides = await tx<{ id: string; costItemId: string; unitCost: number; unit: string; createdAt: Date; notes: string | null }[]>`
      select id, cost_item_id, unit_cost, unit, created_at, notes from project_cost_overrides
      where project_id = ${ctx.projectId} and cost_item_id = any(${costItemIds})`;
    for (const o of overrides) {
      push(o.costItemId, {
        id: o.id,
        kind: "PROJECT_OVERRIDE",
        price: o.unitCost,
        unit: o.unit,
        sourceType: "COMPANY_ENTERED",
        sourceName: "Project override",
        companyOwned: true,
        observedAt: o.createdAt.toISOString(),
        verified: true,
        isDemo: false,
      });
    }
  }

  const saved = await tx<{ id: string; costItemId: string; unitCost: number; unit: string; updatedAt: Date; vendor: string | null }[]>`
    select id, cost_item_id, unit_cost, unit, updated_at, vendor from company_cost_items
    where company_id = ${ctx.companyId} and cost_item_id = any(${costItemIds})`;
  for (const s of saved) {
    push(s.costItemId, {
      id: s.id,
      kind: "COMPANY_SAVED",
      price: s.unitCost,
      unit: s.unit,
      sourceType: "COMPANY_ENTERED",
      sourceName: s.vendor ? `Company cost (${s.vendor})` : "Company cost",
      companyOwned: true,
      observedAt: s.updatedAt.toISOString(),
      verified: true,
      isDemo: false,
    });
  }

  // Most recent observations per item (bounded — scales to millions of rows via the item/date index).
  const obs = await tx<ObservationRow[]>`
    select o.id, o.cost_item_id, o.company_id, o.source_type, s.name as source_name, o.price, o.unit, o.region_id,
           r.name as region_name, o.postal_code, o.observed_at, o.effective_date, o.expiration_date,
           o.verification_status, (o.is_demo or coalesce(s.is_demo, false)) as is_demo, o.sample_count
    from unnest(${costItemIds}::uuid[]) as ids(item_id)
    cross join lateral (
      select * from pricing_observations po
      where po.cost_item_id = ids.item_id and po.verification_status <> 'REJECTED'
        and (po.company_id is null or po.company_id = ${ctx.companyId})
      order by po.observed_at desc limit 40
    ) o
    left join pricing_sources s on s.id = o.source_id
    left join regions r on r.id = o.region_id`;
  for (const o of obs) {
    // Company-entered observations duplicate the saved company cost history; the saved cost is the live value.
    if (o.companyId && o.sourceType === "COMPANY_ENTERED") continue;
    push(o.costItemId, {
      id: o.id,
      kind: "OBSERVATION",
      price: o.price,
      unit: o.unit,
      sourceType: o.sourceType,
      sourceName: o.sourceName ?? o.sourceType,
      companyOwned: o.companyId !== null,
      observedAt: o.observedAt.toISOString(),
      effectiveDate: o.effectiveDate,
      expirationDate: o.expirationDate,
      verified: o.verificationStatus === "VERIFIED",
      isDemo: o.isDemo || o.sourceType === "DEMO",
      postalCode: o.postalCode,
      regionId: o.regionId,
      regionName: o.regionName,
      sampleCount: o.sampleCount,
    });
  }

  const refs = await tx<{ id: string; costItemId: string; price: number; unit: string; regionId: string | null; regionName: string | null; sampleCount: number; isDemo: boolean; effectiveDate: string; sourceType: SourceType }[]>`
    select p.id, p.cost_item_id, p.price, p.unit, p.region_id, r.name as region_name, p.sample_count, p.is_demo, p.effective_date, p.source_type
    from cost_item_prices p left join regions r on r.id = p.region_id
    where p.cost_item_id = any(${costItemIds}) and p.superseded_at is null`;
  for (const p of refs) {
    push(p.costItemId, {
      id: p.id,
      kind: "REFERENCE_PRICE",
      price: p.price,
      unit: p.unit,
      sourceType: p.isDemo ? "DEMO" : p.sourceType,
      sourceName: p.isDemo ? "Industry demo reference (DEMO DATA)" : `Industry reference${p.regionName ? ` — ${p.regionName}` : " — national"}`,
      companyOwned: false,
      observedAt: new Date(p.effectiveDate).toISOString(),
      verified: !p.isDemo,
      isDemo: p.isDemo,
      regionId: p.regionId,
      regionName: p.regionName,
      sampleCount: p.sampleCount,
    });
  }

  // Equipment rental/ownership rates for equipment linked to these items.
  const eq = await tx<{ id: string; costItemId: string; rate: number; unit: string; companyId: string | null; sourceType: SourceType; isDemo: boolean; effectiveDate: string; regionId: string | null }[]>`
    select er.id, ei.cost_item_id, er.rate, er.unit, er.company_id, er.source_type, er.is_demo, er.effective_date, er.region_id
    from equipment_rates er join equipment_items ei on ei.id = er.equipment_item_id
    where ei.cost_item_id = any(${costItemIds}) and (er.company_id is null or er.company_id = ${ctx.companyId})`;
  for (const e of eq) {
    push(e.costItemId, {
      id: e.id,
      kind: "OBSERVATION",
      price: e.rate,
      unit: e.unit,
      sourceType: e.isDemo ? "DEMO" : e.sourceType,
      sourceName: e.companyId ? "Company equipment rate" : e.isDemo ? "Equipment rate (DEMO DATA)" : "Equipment rate reference",
      companyOwned: e.companyId !== null,
      observedAt: new Date(e.effectiveDate).toISOString(),
      verified: !e.isDemo,
      isDemo: e.isDemo,
      regionId: e.regionId,
    });
  }
  return out;
}

export function selectFor(candidates: PriceCandidate[] | undefined, unit: string, ctx: PricingContext, now = new Date()): PriceSelection {
  return selectPrice(candidates ?? [], {
    now,
    targetUnit: unit,
    postalCode: ctx.postalCode,
    regionId: ctx.regionId,
    allowDemo: ctx.allowDemo,
    tierOrder: ctx.tierOrder ?? undefined,
    supplierMaxAgeDays: ctx.supplierMaxAgeDays,
    actualMaxAgeDays: ctx.actualMaxAgeDays,
  });
}

export async function resolveLaborRates(
  tx: Tx,
  roleIds: string[],
  ctx: PricingContext,
): Promise<Map<string, LaborRateResolution>> {
  const out = new Map<string, LaborRateResolution>();
  if (roleIds.length === 0) return out;
  const roles = await tx<{ id: string; code: string; name: string }[]>`select id, code, name from labor_roles where id = any(${roleIds})`;
  const company = await tx<{ laborRoleId: string; burdenedRate: number }[]>`
    select labor_role_id, burdened_rate from company_labor_rates where company_id = ${ctx.companyId} and labor_role_id = any(${roleIds})`;
  const refs = await tx<{ laborRoleId: string; burdenedRate: number; isDemo: boolean; regionId: string | null; sourceType: string }[]>`
    select distinct on (lr.labor_role_id) lr.labor_role_id, lr.burdened_rate, lr.is_demo, lr.region_id, lr.source_type
    from labor_rates lr left join regions g on g.id = lr.region_id
    where lr.labor_role_id = any(${roleIds})
      -- Only the company's own region or national data; never another state's wages.
      and (lr.region_id is null or g.kind = 'NATIONAL' or lr.region_id = ${ctx.regionId ?? null}::uuid)
    -- Real data before demo, local before national, newest first.
    order by lr.labor_role_id, lr.is_demo asc, (lr.region_id is not distinct from ${ctx.regionId ?? null}::uuid) desc, lr.effective_date desc`;
  for (const r of roles) {
    const c = company.find((x) => x.laborRoleId === r.id);
    if (c) {
      out.set(r.id, { status: "RESOLVED", roleId: r.id, roleCode: r.code, roleName: r.name, hourlyCost: c.burdenedRate, source: "COMPANY", isDemo: false });
      continue;
    }
    const ref = refs.find((x) => x.laborRoleId === r.id);
    if (ref && (!ref.isDemo || ctx.allowDemo)) {
      out.set(r.id, {
        status: "RESOLVED",
        roleId: r.id,
        roleCode: r.code,
        roleName: r.name,
        hourlyCost: ref.burdenedRate,
        source: ref.isDemo ? "DEMO" : "REFERENCE",
        isDemo: ref.isDemo,
        note: ref.isDemo
          ? "DEMO labor rate — set your company's burdened rate."
          : "Reference wage data — not your company's labor cost. Set your burdened rate.",
      });
    } else {
      out.set(r.id, { status: "RATE_REQUIRED", roleId: r.id, roleCode: r.code, roleName: r.name, note: "Set your company's burdened labor rate." });
    }
  }
  return out;
}

export async function resolveProductivity(
  tx: Tx,
  ids: string[],
  ctx: PricingContext,
): Promise<Map<string, ProductivityResolution>> {
  const out = new Map<string, ProductivityResolution>();
  if (ids.length === 0) return out;
  const rows = await tx<{ id: string; activityCode: string; activity: string; unit: string; laborHoursPerUnit: number | null; isDemo: boolean; crewSize: number | null; companyHours: number | null; ownedByCompany: boolean }[]>`
    select p.id, p.activity_code, p.activity, p.unit, p.labor_hours_per_unit, p.is_demo, p.crew_size, cp.labor_hours_per_unit as company_hours, (p.company_id is not null) as owned_by_company
    from productivity_rates p
    left join company_productivity_rates cp on cp.productivity_rate_id = p.id and cp.company_id = ${ctx.companyId}
    where p.id = any(${ids})`;
  for (const r of rows) {
    const base = { productivityId: r.id, activityCode: r.activityCode, activity: r.activity, unit: r.unit, crew: r.crewSize ? `${r.crewSize}-person crew` : null };
    if (r.companyHours !== null) {
      out.set(r.id, { ...base, status: "RESOLVED", hoursPerUnit: r.companyHours, source: "COMPANY", isDemo: false });
    } else if (r.laborHoursPerUnit !== null && (!r.isDemo || ctx.allowDemo)) {
      out.set(r.id, {
        ...base,
        status: "RESOLVED",
        hoursPerUnit: r.laborHoursPerUnit,
        source: r.ownedByCompany ? "COMPANY" : r.isDemo ? "DEMO" : "REFERENCE",
        isDemo: r.isDemo,
        note: r.isDemo ? "DEMO productivity assumption — confirm with your crew's production." : undefined,
      });
    } else {
      out.set(r.id, { ...base, status: "PRODUCTIVITY_REQUIRED", note: "Enter labor hours per unit for your crew." });
    }
  }
  return out;
}
