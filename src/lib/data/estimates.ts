import "server-only";
import type { Tx } from "@/lib/db";
import {
  calculateAssembly,
  calculateEstimateTotals,
  emptyBreakdown,
  incompleteComponentCount,
  round2,
  sellingPriceForDirectCost,
  type AssemblyResult,
  type AssemblySnapshot,
  type ComponentOverrides,
  type CostBreakdown,
  type CostType,
  type EstimateTotals,
  type PricingSettings,
  type PriceTier,
} from "@/lib/engine";
import { tradeLabel, tradeOrder } from "@/lib/trades";
import { buildAssemblySnapshot } from "./snapshots";
import type { PricingContext } from "./pricing";

export const ESTIMATE_STATUSES = ["DRAFT", "READY", "SENT", "VIEWED", "ACCEPTED", "DECLINED", "WON", "LOST"] as const;
export type EstimateStatus = (typeof ESTIMATE_STATUSES)[number];

export const PROJECT_STATUSES = [
  "LEAD",
  "ESTIMATING",
  "ESTIMATE_READY",
  "PROPOSAL_SENT",
  "ACCEPTED",
  "SCHEDULED",
  "IN_PROGRESS",
  "COMPLETED",
  "LOST",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export interface EstimateRow {
  id: string;
  companyId: string;
  projectId: string;
  estimateNumber: string;
  title: string;
  status: EstimateStatus;
  description: string | null;
  scopeInterpretation: unknown;
  pricingMethod: "MARKUP" | "MARGIN";
  overheadPercent: number;
  markupPercent: number;
  marginPercent: number;
  taxPercent: number;
  taxBasis: "SELLING_PRICE" | "MATERIALS" | "NONE";
  totals: EstimateTotals | null;
  directCost: number;
  customerPrice: number;
  incompleteItems: number;
  usesDemoData: boolean;
  internalNotes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface EstimateAssemblyRow {
  id: string;
  sectionId: string;
  assemblyId: string | null;
  assemblyLineageId: string | null;
  assemblyCode: string;
  assemblyVersion: number;
  name: string;
  customerDescription: string | null;
  inputs: Record<string, number | null>;
  modifierSelections: Record<string, string>;
  snapshot: AssemblySnapshot;
  inclusionReason: string;
  source: string;
  displayOrder: number;
}

export interface EstimateItemRow {
  id: string;
  sectionId: string;
  costItemId: string | null;
  description: string;
  costType: CostType;
  quantity: number | null;
  unit: string;
  unitCost: number | null;
  laborHours: number | null;
  laborRate: number | null;
  priceSource: string | null;
  notes: string | null;
  displayOrder: number;
}

export interface EstimateAssemblyView extends EstimateAssemblyRow {
  overrides: Record<string, ComponentOverrides>;
  result: AssemblyResult;
  sellingPrice: number;
  latestVersion: number | null;
}

export interface EstimateItemView extends EstimateItemRow {
  cost: CostBreakdown;
  complete: boolean;
  missing: string | null;
  sellingPrice: number;
}

export interface EstimateSectionView {
  id: string;
  name: string;
  tradeKey: string;
  displayOrder: number;
  assemblies: EstimateAssemblyView[];
  items: EstimateItemView[];
  direct: number;
  sellingPrice: number;
}

export function pricingOf(e: Pick<EstimateRow, "overheadPercent" | "pricingMethod" | "markupPercent" | "marginPercent" | "taxPercent" | "taxBasis">): PricingSettings {
  return {
    overheadPercent: e.overheadPercent,
    pricingMethod: e.pricingMethod,
    markupPercent: e.markupPercent,
    marginPercent: e.marginPercent,
    taxPercent: e.taxPercent,
    taxBasis: e.taxBasis,
  };
}

export function calculateItem(i: Pick<EstimateItemRow, "costType" | "quantity" | "unitCost" | "laborHours" | "laborRate" | "unit">): { cost: CostBreakdown; complete: boolean; missing: string | null } {
  const cost = emptyBreakdown();
  if (i.costType === "LABOR") {
    if (i.laborHours === null) return { cost, complete: false, missing: "MEASUREMENT REQUIRED — labor hours" };
    if (i.laborRate === null) return { cost, complete: false, missing: "LABOR RATE REQUIRED" };
    cost.labor = i.laborHours * i.laborRate;
    cost.laborHours = i.laborHours;
    cost.direct = cost.labor;
    return { cost, complete: true, missing: null };
  }
  if (i.quantity === null) return { cost, complete: false, missing: "MEASUREMENT REQUIRED" };
  if (i.unitCost === null) return { cost, complete: false, missing: "PRICE REQUIRED" };
  const amount = i.quantity * i.unitCost;
  const key = ({ MATERIAL: "material", EQUIPMENT: "equipment", SUBCONTRACTOR: "subcontractor", ALLOWANCE: "allowance", OTHER: "other" } as const)[
    i.costType as Exclude<CostType, "LABOR">
  ];
  cost[key] = amount;
  cost.direct = amount;
  return { cost, complete: true, missing: null };
}

export function pricingContextFor(
  companyId: string,
  settings: { allowDemoPricing: boolean; priceTierOrder: string[] | null; supplierMaxAgeDays: number; actualMaxAgeDays: number },
  company: { postalCode: string | null; regionId: string | null },
  projectId?: string | null,
  projectPostal?: string | null,
): PricingContext {
  return {
    companyId,
    projectId,
    postalCode: projectPostal || company.postalCode,
    regionId: company.regionId,
    allowDemo: settings.allowDemoPricing,
    tierOrder: (settings.priceTierOrder as PriceTier[] | null) ?? null,
    supplierMaxAgeDays: settings.supplierMaxAgeDays,
    actualMaxAgeDays: settings.actualMaxAgeDays,
  };
}

/** Finds the assembly a company should use for a code: its own first, then the published Industry version. */
export async function findAssemblyByCode(tx: Tx, companyId: string, code: string): Promise<{ id: string; lineageId: string; name: string; tradeKey: string } | null> {
  const [row] = await tx<{ id: string; lineageId: string; name: string; tradeKey: string }[]>`
    select id, lineage_id, name, trade_key from assemblies
    where code = ${code}
      and ((company_id = ${companyId} and status <> 'DEPRECATED') or (company_id is null and status = 'PUBLISHED'))
    order by (company_id is not null) desc, version desc limit 1`;
  return row ?? null;
}

export async function ensureSection(tx: Tx, estimateId: string, companyId: string, tradeKey: string): Promise<string> {
  const [existing] = await tx<{ id: string }[]>`
    select id from estimate_sections where estimate_id = ${estimateId} and trade_key = ${tradeKey} order by display_order limit 1`;
  if (existing) return existing.id;
  const [row] = await tx<{ id: string }[]>`
    insert into estimate_sections (estimate_id, company_id, name, trade_key, display_order)
    values (${estimateId}, ${companyId}, ${tradeLabel(tradeKey)}, ${tradeKey}, ${tradeOrder(tradeKey)})
    returning id`;
  return row.id;
}

export interface AddAssemblyInput {
  estimateId: string;
  companyId: string;
  userId: string;
  assemblyId: string;
  inputs: Record<string, number | null>;
  modifierSelections?: Record<string, string>;
  inclusionReason: string;
  source: "AI_SCOPE" | "KEYWORD_SCOPE" | "TEMPLATE" | "ESTIMATOR" | "REVIEW_SUGGESTION";
  pricing: PricingContext;
  sectionId?: string;
}

export async function addAssemblyToEstimate(tx: Tx, input: AddAssemblyInput): Promise<string> {
  const snapshot = await buildAssemblySnapshot(tx, input.assemblyId, input.pricing);
  const sectionId = input.sectionId ?? (await ensureSection(tx, input.estimateId, input.companyId, snapshot.trade));
  const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from estimate_assemblies where estimate_id = ${input.estimateId}`;
  const [lineage] = await tx<{ lineageId: string }[]>`select lineage_id from assemblies where id = ${input.assemblyId}`;
  // Only keep inputs the assembly defines.
  const inputs: Record<string, number | null> = {};
  for (const def of snapshot.inputs) {
    const v = input.inputs[def.key];
    inputs[def.key] = typeof v === "number" && Number.isFinite(v) ? v : null;
  }
  const [ea] = await tx<{ id: string }[]>`
    insert into estimate_assemblies (estimate_id, section_id, company_id, assembly_id, assembly_lineage_id, assembly_code, assembly_version,
      name, customer_description, inputs, modifier_selections, snapshot, inclusion_reason, source, display_order, created_by)
    values (${input.estimateId}, ${sectionId}, ${input.companyId}, ${input.assemblyId}, ${lineage?.lineageId ?? null}, ${snapshot.code},
      ${snapshot.version}, ${snapshot.name}, ${snapshot.description ?? null}, ${tx.json(inputs)}, ${tx.json(input.modifierSelections ?? {})},
      ${tx.json(snapshot as unknown as Parameters<typeof tx.json>[0])}, ${input.inclusionReason}, ${input.source}, ${n}, ${input.userId})
    returning id`;
  for (const c of snapshot.components) {
    await tx`
      insert into estimate_component_snapshots (estimate_assembly_id, company_id, component_key, name, cost_type, quantity_formula, unit,
        waste_percent, cost_item_id, frozen_component, price_resolution, labor_rate_resolution, productivity_resolution)
      values (${ea.id}, ${input.companyId}, ${c.key}, ${c.name}, ${c.costType}, ${c.quantityFormula}, ${c.unit}, ${c.wastePercent},
        ${c.costItemId ?? null}, ${tx.json(c as unknown as Parameters<typeof tx.json>[0])},
        ${c.price ? tx.json(c.price as unknown as Parameters<typeof tx.json>[0]) : null},
        ${c.laborRate ? tx.json(c.laborRate as unknown as Parameters<typeof tx.json>[0]) : null},
        ${c.productivity ? tx.json(c.productivity as unknown as Parameters<typeof tx.json>[0]) : null})`;
  }
  if (lineage) await tx`select touch_company_assembly(${input.companyId}, ${lineage.lineageId})`;
  return ea.id;
}

async function loadOverrides(tx: Tx, estimateId: string): Promise<Map<string, Record<string, ComponentOverrides>>> {
  const rows = await tx<{ estimateAssemblyId: string; componentKey: string; overrides: ComponentOverrides }[]>`
    select s.estimate_assembly_id, s.component_key, s.overrides
    from estimate_component_snapshots s join estimate_assemblies a on a.id = s.estimate_assembly_id
    where a.estimate_id = ${estimateId} and s.overrides <> '{}'::jsonb`;
  const map = new Map<string, Record<string, ComponentOverrides>>();
  for (const r of rows) {
    const m = map.get(r.estimateAssemblyId) ?? {};
    m[r.componentKey] = r.overrides;
    map.set(r.estimateAssemblyId, m);
  }
  return map;
}

export interface ComputedEstimate {
  estimate: EstimateRow;
  sections: EstimateSectionView[];
  totals: EstimateTotals;
}

/** Recomputes an estimate entirely from its frozen snapshots + estimator inputs/overrides. */
export async function computeEstimate(tx: Tx, estimateId: string): Promise<ComputedEstimate | null> {
  const [estimate] = await tx<EstimateRow[]>`select * from estimates where id = ${estimateId}`;
  if (!estimate) return null;
  const pricing = pricingOf(estimate);
  const sections = await tx<{ id: string; name: string; tradeKey: string; displayOrder: number }[]>`
    select id, name, trade_key, display_order from estimate_sections where estimate_id = ${estimateId} order by display_order, created_at`;
  const assemblies = await tx<EstimateAssemblyRow[]>`
    select id, section_id, assembly_id, assembly_lineage_id, assembly_code, assembly_version, name, customer_description, inputs,
           modifier_selections, snapshot, inclusion_reason, source, display_order
    from estimate_assemblies where estimate_id = ${estimateId} order by display_order, created_at`;
  const items = await tx<EstimateItemRow[]>`
    select id, section_id, cost_item_id, description, cost_type, quantity, unit, unit_cost, labor_hours, labor_rate, price_source, notes, display_order
    from estimate_items where estimate_id = ${estimateId} order by display_order, created_at`;
  const overrides = await loadOverrides(tx, estimateId);
  const lineages = [...new Set(assemblies.map((a) => a.assemblyLineageId).filter((x): x is string => !!x))];
  const latest = lineages.length
    ? await tx<{ lineageId: string; version: number }[]>`
        select lineage_id, max(version)::int as version from assemblies
        where lineage_id = any(${lineages}) and ((company_id is null and status = 'PUBLISHED') or (company_id is not null and status <> 'DEPRECATED'))
        group by lineage_id`
    : [];
  const latestMap = new Map(latest.map((l) => [l.lineageId, l.version]));

  const lines: { cost: CostBreakdown; incomplete: number; usesDemoData: boolean }[] = [];
  const sectionViews: EstimateSectionView[] = sections.map((s) => ({ ...s, assemblies: [], items: [], direct: 0, sellingPrice: 0 }));
  const sectionById = new Map(sectionViews.map((s) => [s.id, s]));

  for (const a of assemblies) {
    const ov = overrides.get(a.id) ?? {};
    const result = calculateAssembly(a.snapshot, { inputs: a.inputs, modifierSelections: a.modifierSelections, overrides: ov });
    const sellingPrice = round2(sellingPriceForDirectCost(result.totals.direct, pricing));
    lines.push({ cost: result.totals, incomplete: incompleteComponentCount(result), usesDemoData: result.usesDemoData });
    const view: EstimateAssemblyView = {
      ...a,
      overrides: ov,
      result,
      sellingPrice,
      latestVersion: a.assemblyLineageId ? (latestMap.get(a.assemblyLineageId) ?? null) : null,
    };
    const sec = sectionById.get(a.sectionId);
    if (sec) {
      sec.assemblies.push(view);
      sec.direct += result.totals.direct;
      sec.sellingPrice += sellingPrice;
    }
  }
  for (const i of items) {
    const c = calculateItem(i);
    const sellingPrice = round2(sellingPriceForDirectCost(c.cost.direct, pricing));
    lines.push({ cost: c.cost, incomplete: c.complete ? 0 : 1, usesDemoData: false });
    const sec = sectionById.get(i.sectionId);
    if (sec) {
      sec.items.push({ ...i, ...c, sellingPrice });
      sec.direct += c.cost.direct;
      sec.sellingPrice += sellingPrice;
    }
  }
  const totals = calculateEstimateTotals(lines, pricing);
  return { estimate, sections: sectionViews.sort((a, b) => a.displayOrder - b.displayOrder), totals };
}

/** Recalculate and persist cached totals (used for lists, dashboards and analytics). */
export async function recalculateEstimate(tx: Tx, estimateId: string): Promise<ComputedEstimate | null> {
  const computed = await computeEstimate(tx, estimateId);
  if (!computed) return null;
  for (const s of computed.sections) {
    for (const a of s.assemblies) {
      await tx`
        update estimate_assemblies set direct_cost = ${round2(a.result.totals.direct)}, selling_price = ${a.sellingPrice},
          status = ${a.result.status},
          result = ${tx.json({ totals: a.result.totals, issues: a.result.issues, usesDemoData: a.result.usesDemoData } as unknown as Parameters<typeof tx.json>[0])}
        where id = ${a.id}`;
      for (const c of a.result.components) {
        await tx`
          update estimate_component_snapshots set calculated_quantity = ${c.quantity}, calculated_hours = ${c.laborHours},
            calculated_cost = ${tx.json(c.cost as unknown as Parameters<typeof tx.json>[0])}, status = ${c.status}
          where estimate_assembly_id = ${a.id} and component_key = ${c.key}`;
      }
    }
  }
  const t = computed.totals;
  await tx`
    update estimates set totals = ${tx.json(t as unknown as Parameters<typeof tx.json>[0])}, direct_cost = ${t.direct}, customer_price = ${t.customerPrice},
      incomplete_items = ${t.incompleteItems}, uses_demo_data = ${t.usesDemoData}
    where id = ${estimateId}`;
  return computed;
}

export async function createEstimateRecord(
  tx: Tx,
  args: {
    companyId: string;
    userId: string;
    projectId: string;
    title: string;
    description?: string | null;
    scopeInterpretation?: unknown;
    pricing: PricingSettings;
  },
): Promise<string> {
  const [{ num }] = await tx<{ num: string }[]>`select next_document_number(${args.companyId}, 'ESTIMATE') as num`;
  const [row] = await tx<{ id: string }[]>`
    insert into estimates (company_id, project_id, estimate_number, title, description, scope_interpretation, pricing_method,
      overhead_percent, markup_percent, margin_percent, tax_percent, tax_basis, created_by)
    values (${args.companyId}, ${args.projectId}, ${num}, ${args.title}, ${args.description ?? null},
      ${args.scopeInterpretation ? tx.json(args.scopeInterpretation as Parameters<typeof tx.json>[0]) : null},
      ${args.pricing.pricingMethod}, ${args.pricing.overheadPercent}, ${args.pricing.markupPercent}, ${args.pricing.marginPercent},
      ${args.pricing.taxPercent}, ${args.pricing.taxBasis}, ${args.userId})
    returning id`;
  return row.id;
}

export async function logActivity(
  tx: Tx,
  a: { companyId: string; userId: string | null; entityType: string; entityId?: string | null; action: string; summary: string; metadata?: Record<string, unknown> },
): Promise<void> {
  await tx`
    insert into activity_log (company_id, user_id, entity_type, entity_id, action, summary, metadata)
    values (${a.companyId}, ${a.userId}, ${a.entityType}, ${a.entityId ?? null}, ${a.action}, ${a.summary}, ${tx.json((a.metadata ?? {}) as Parameters<typeof tx.json>[0])})`;
}
