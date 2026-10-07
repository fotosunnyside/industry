import "server-only";
import type { Tx } from "@/lib/db";
import {
  computeConfidence,
  computeReferenceRange,
  convertUnitPrice,
  reviewEstimate,
  type ConfidenceLevel,
  type PricingSettings,
  type RangeComponentInput,
  type ReviewSuggestion,
} from "@/lib/engine";
import type { ComputedEstimate } from "./estimates";
import { pricingOf } from "./estimates";

export async function getReviewSuggestions(tx: Tx, companyId: string, computed: ComputedEstimate): Promise<ReviewSuggestion[]> {
  const assemblies = computed.sections.flatMap((s) => s.assemblies);
  const codes = assemblies.map((a) => a.assemblyCode);
  const trades = [...new Set(assemblies.map((a) => a.snapshot.trade))];
  const rules = await tx<{ id: string; triggerAssemblyCodes: string[]; triggerTrades: string[]; suggestAssemblyCode: string; suggestLabel: string; reason: string }[]>`
    select id, trigger_assembly_codes, trigger_trades, suggest_assembly_code, suggest_label, reason from scope_review_rules
    where is_active and (company_id is null or company_id = ${companyId}) and (trigger_assembly_codes && ${codes} or trigger_trades && ${trades})`;
  const templates = await tx<{ id: string; name: string; assemblyCodes: string[] }[]>`
    select t.id, t.name, array_agg(i.assembly_code) as assembly_codes
    from templates t join template_sections s on s.template_id = t.id join template_items i on i.template_section_id = s.id
    where (t.company_id is null or t.company_id = ${companyId})
    group by t.id having array_agg(i.assembly_code) && ${codes}`;
  const decided = await tx<{ assemblyCode: string }[]>`select assembly_code from estimate_review_decisions where estimate_id = ${computed.estimate.id}`;
  const allCodes = [...new Set([...rules.map((r) => r.suggestAssemblyCode), ...templates.flatMap((t) => t.assemblyCodes)])];
  const names = allCodes.length
    ? await tx<{ code: string; name: string }[]>`
        select distinct on (code) code, name from assemblies where code = any(${allCodes})
          and ((company_id = ${companyId} and status <> 'DEPRECATED') or (company_id is null and status = 'PUBLISHED'))
        order by code, (company_id is not null) desc, version desc`
    : [];
  const available = new Set(names.map((n) => n.code));
  return reviewEstimate({
    assemblyCodes: codes,
    trades,
    rules,
    templates,
    decided: decided.map((d) => d.assemblyCode),
    assemblyNames: Object.fromEntries(names.map((n) => [n.code, n.name])),
  }).filter((s) => available.has(s.assemblyCode));
}

export interface PriceIntelligence {
  yourPrice: number;
  directCost: number;
  range: ReturnType<typeof computeReferenceRange>;
  includeDemo: boolean;
  confidence: ConfidenceLevel;
  history: {
    assemblyCode: string;
    name: string;
    unit: string;
    yourPricePerUnit: number | null;
    companyAvgPerUnit: number | null;
    companyJobs: number;
    lastPricePerUnit: number | null;
    actualCostPerUnit: number | null;
    actualJobs: number;
  }[];
}

/**
 * "Is my price right?" — compares the estimate only against data that exists:
 * stored price observations (reference range) and the company's own history.
 */
export async function getPriceIntelligence(tx: Tx, companyId: string, computed: ComputedEstimate, includeDemo: boolean): Promise<PriceIntelligence> {
  const pricing: PricingSettings = pricingOf(computed.estimate);
  const comps: { key: string; name: string; costType: RangeComponentInput["costType"]; quantity: number; direct: number; costItemId: string | null; unit: string }[] = [];
  for (const s of computed.sections) {
    for (const a of s.assemblies) {
      for (const c of a.result.components) {
        if (c.status !== "COMPLETE" || c.quantity === null) continue;
        const snap = a.snapshot.components.find((x) => x.key === c.key);
        comps.push({ key: `${a.id}:${c.key}`, name: c.name, costType: c.costType, quantity: c.quantity, direct: c.cost.direct, costItemId: snap?.costItemId ?? null, unit: c.unit });
      }
    }
    for (const i of s.items) {
      if (!i.complete) continue;
      comps.push({ key: i.id, name: i.description, costType: i.costType, quantity: i.costType === "LABOR" ? (i.laborHours ?? 0) : (i.quantity ?? 0), direct: i.cost.direct, costItemId: i.costItemId, unit: i.unit });
    }
  }
  const itemIds = [...new Set(comps.map((c) => c.costItemId).filter((x): x is string => !!x))];
  const obs = itemIds.length
    ? await tx<{ costItemId: string; price: number; unit: string; isDemo: boolean; sourceType: string; observedAt: Date; verified: boolean }[]>`
        select o.cost_item_id, o.price, o.unit, (o.is_demo or coalesce(s.is_demo, false)) as is_demo, o.source_type, o.observed_at, o.verification_status = 'VERIFIED' as verified
        from pricing_observations o left join pricing_sources s on s.id = o.source_id
        where o.cost_item_id = any(${itemIds}) and o.verification_status <> 'REJECTED' and o.observed_at > now() - interval '18 months'
          and (o.company_id is null or o.company_id = ${companyId}) and o.source_type <> 'COMPANY_ENTERED'`
    : [];
  const rangeInputs: RangeComponentInput[] = comps.map((c) => {
    const prices = obs
      .filter((o) => o.costItemId === c.costItemId && (includeDemo || (!o.isDemo && o.sourceType !== "DEMO")))
      .map((o) => convertUnitPrice(o.price, o.unit, c.unit))
      .filter((p): p is number => p !== null && p > 0);
    return { key: c.key, name: c.name, costType: c.costType, quantity: c.quantity, currentDirectCost: c.direct, observationPrices: prices };
  });
  const range = computeReferenceRange(rangeInputs, pricing);
  const confidence = computeConfidence(
    obs
      .filter((o) => includeDemo || !o.isDemo)
      .map((o) => ({ price: o.price, sourceType: o.sourceType as never, observedAt: o.observedAt, verified: o.verified, isDemo: o.isDemo, geography: "REGION" as const })),
  ).level;

  // Company history per assembly (own estimates and recorded actuals only).
  const history: PriceIntelligence["history"] = [];
  for (const s of computed.sections) {
    for (const a of s.assemblies) {
      const primary = a.snapshot.primaryInput;
      const qty = a.inputs[primary] ?? null;
      const unit = a.snapshot.inputs.find((i) => i.key === primary)?.unit ?? a.snapshot.estimateUnit;
      const [h] = await tx<{ avg: number | null; jobs: number; last: number | null }[]>`
        select avg(ea.selling_price / nullif((ea.inputs ->> ${primary})::numeric, 0)) as avg, count(*)::int as jobs,
               (array_agg(ea.selling_price / nullif((ea.inputs ->> ${primary})::numeric, 0) order by e.created_at desc))[1] as last
        from estimate_assemblies ea join estimates e on e.id = ea.estimate_id
        where ea.company_id = ${companyId} and ea.assembly_code = ${a.assemblyCode} and e.id <> ${computed.estimate.id}
          and e.status in ('ACCEPTED', 'WON', 'SENT', 'VIEWED') and ea.status = 'COMPLETE' and (ea.inputs ->> ${primary}) is not null`;
      const [act] = await tx<{ perUnit: number | null; jobs: number }[]>`
        select avg(actual_total / nullif(actual_quantity, 0)) as per_unit, count(*)::int as jobs
        from historical_actual_costs where company_id = ${companyId} and assembly_code = ${a.assemblyCode} and actual_total is not null`;
      history.push({
        assemblyCode: a.assemblyCode,
        name: a.name,
        unit,
        yourPricePerUnit: qty ? a.sellingPrice / qty : null,
        companyAvgPerUnit: h.avg,
        companyJobs: h.jobs,
        lastPricePerUnit: h.last,
        actualCostPerUnit: act.perUnit,
        actualJobs: act.jobs,
      });
    }
  }
  return { yourPrice: computed.totals.customerPrice, directCost: computed.totals.direct, range, includeDemo, confidence, history };
}
