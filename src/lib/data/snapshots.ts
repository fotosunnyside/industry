import "server-only";
import type { Tx } from "@/lib/db";
import type {
  AssemblySnapshot,
  ComponentSnapshot,
  CostType,
  DerivedVariableDef,
  InputVariableDef,
  ModifierEffect,
  ModifierSnapshot,
} from "@/lib/engine";
import { MAX_NESTING_DEPTH } from "@/lib/engine";
import { loadPriceCandidates, resolveLaborRates, resolveProductivity, selectFor, type PricingContext } from "./pricing";

export interface AssemblyRow {
  id: string;
  companyId: string | null;
  lineageId: string;
  version: number;
  code: string;
  name: string;
  description: string | null;
  tradeKey: string;
  estimateUnit: string;
  primaryInput: string;
  inputs: InputVariableDef[];
  derived: DerivedVariableDef[];
  status: string;
}

export interface ComponentRow {
  id: string;
  assemblyId: string;
  componentKey: string;
  displayOrder: number;
  name: string;
  costType: CostType;
  costItemId: string | null;
  costItemCode: string | null;
  laborRoleId: string | null;
  productivityRateId: string | null;
  equipmentItemId: string | null;
  subAssemblyLineageId: string | null;
  subAssemblyInputs: Record<string, string> | null;
  quantityFormula: string;
  unit: string;
  wastePercent: number;
  applyWasteToLabor: boolean;
  roundUp: boolean;
  isOptional: boolean;
  defaultEnabled: boolean;
  notes: string | null;
}

export async function loadAssemblyRows(tx: Tx, assemblyId: string) {
  const [assembly] = await tx<AssemblyRow[]>`
    select id, company_id, lineage_id, version, code, name, description, trade_key, estimate_unit, primary_input, inputs, derived, status
    from assemblies where id = ${assemblyId}`;
  if (!assembly) return null;
  const components = await tx<ComponentRow[]>`
    select c.id, c.assembly_id, c.component_key, c.display_order, c.name, c.cost_type, c.cost_item_id, i.item_code as cost_item_code,
           c.labor_role_id, c.productivity_rate_id, c.equipment_item_id, c.sub_assembly_lineage_id, c.sub_assembly_inputs,
           c.quantity_formula, c.unit, c.waste_percent, c.apply_waste_to_labor, c.round_up, c.is_optional, c.default_enabled, c.notes
    from assembly_components c left join cost_items i on i.id = c.cost_item_id
    where c.assembly_id = ${assemblyId} order by c.display_order, c.component_key`;
  const modifiers = await tx<{ id: string; modifierKey: string; label: string; description: string | null }[]>`
    select id, modifier_key, label, description from assembly_modifiers where assembly_id = ${assemblyId} order by display_order, modifier_key`;
  const options = modifiers.length
    ? await tx<{ modifierId: string; optionKey: string; label: string; isDefault: boolean; effects: ModifierEffect[] }[]>`
        select modifier_id, option_key, label, is_default, effects from modifier_options
        where modifier_id = any(${modifiers.map((m) => m.id)}) order by display_order, option_key`
    : [];
  const mods: ModifierSnapshot[] = modifiers.map((m) => ({
    key: m.modifierKey,
    label: m.label,
    description: m.description ?? undefined,
    options: options
      .filter((o) => o.modifierId === m.id)
      .map((o) => ({ key: o.optionKey, label: o.label, isDefault: o.isDefault, effects: o.effects })),
  }));
  return { assembly, components, modifiers: mods };
}

/**
 * The version of an assembly lineage a company should use for new estimates:
 * Industry assemblies → latest PUBLISHED version; company assemblies → latest non-deprecated version.
 */
export async function currentAssemblyIdForLineage(tx: Tx, lineageId: string): Promise<string | null> {
  const [row] = await tx<{ id: string }[]>`
    select id from assemblies
    where lineage_id = ${lineageId}
      and ((company_id is null and status = 'PUBLISHED') or (company_id is not null and status <> 'DEPRECATED'))
    order by version desc limit 1`;
  return row?.id ?? null;
}

/**
 * Builds a frozen snapshot of an assembly with every price, labor rate and
 * productivity resolved for the company. Stored on the estimate so later
 * catalog changes never alter it.
 */
export async function buildAssemblySnapshot(
  tx: Tx,
  assemblyId: string,
  ctx: PricingContext,
  ancestry: string[] = [],
): Promise<AssemblySnapshot> {
  const loaded = await loadAssemblyRows(tx, assemblyId);
  if (!loaded) throw new Error("Assembly not found or not available to your company.");
  const { assembly, components, modifiers } = loaded;
  if (ancestry.includes(assembly.lineageId) || ancestry.length >= MAX_NESTING_DEPTH) {
    throw new Error(`Circular or too-deep nesting detected at "${assembly.name}".`);
  }
  const itemIds = [...new Set(components.map((c) => c.costItemId).filter((x): x is string => !!x))];
  const roleIds = [...new Set(components.map((c) => c.laborRoleId).filter((x): x is string => !!x))];
  const prodIds = [...new Set(components.map((c) => c.productivityRateId).filter((x): x is string => !!x))];
  const [candidates, rates, prods] = await Promise.all([
    loadPriceCandidates(tx, itemIds, ctx),
    resolveLaborRates(tx, roleIds, ctx),
    resolveProductivity(tx, prodIds, ctx),
  ]);

  const snapComponents: ComponentSnapshot[] = [];
  for (const c of components) {
    const sc: ComponentSnapshot = {
      key: c.componentKey,
      name: c.name,
      costType: c.costType,
      displayOrder: c.displayOrder,
      quantityFormula: c.quantityFormula,
      unit: c.unit,
      wastePercent: c.wastePercent,
      applyWasteToLabor: c.applyWasteToLabor,
      roundUp: c.roundUp,
      isOptional: c.isOptional,
      defaultEnabled: c.defaultEnabled,
      notes: c.notes,
      costItemId: c.costItemId,
      costItemCode: c.costItemCode,
      equipmentItemId: c.equipmentItemId,
    };
    if (c.subAssemblyLineageId) {
      const subId = await currentAssemblyIdForLineage(tx, c.subAssemblyLineageId);
      if (subId) {
        sc.subAssembly = await buildAssemblySnapshot(tx, subId, ctx, [...ancestry, assembly.lineageId]);
        sc.subAssemblyInputs = c.subAssemblyInputs ?? {};
      }
    } else if (c.costType === "LABOR") {
      sc.laborRate = c.laborRoleId ? rates.get(c.laborRoleId) ?? { status: "RATE_REQUIRED" } : { status: "RATE_REQUIRED", note: "No labor role assigned." };
      sc.productivity = c.productivityRateId
        ? prods.get(c.productivityRateId) ?? { status: "PRODUCTIVITY_REQUIRED" }
        : c.unit === "HR"
          ? null
          : { status: "PRODUCTIVITY_REQUIRED", note: "No productivity rate assigned." };
    } else if (c.costItemId) {
      sc.price = selectFor(candidates.get(c.costItemId), c.unit, ctx).resolution;
    } else {
      sc.price = { status: "PRICE_REQUIRED", unit: c.unit, note: "No catalog item linked — enter a price." };
    }
    snapComponents.push(sc);
  }

  return {
    assemblyId: assembly.id,
    code: assembly.code,
    name: assembly.name,
    version: assembly.version,
    status: assembly.status,
    trade: assembly.tradeKey,
    estimateUnit: assembly.estimateUnit,
    primaryInput: assembly.primaryInput,
    description: assembly.description,
    inputs: assembly.inputs,
    derived: assembly.derived,
    components: snapComponents,
    modifiers,
    capturedAt: new Date().toISOString(),
  };
}

/** Detects whether adding `childLineage` under `parentLineage` would create a cycle. */
export async function wouldCreateCycle(tx: Tx, parentLineage: string, childLineage: string): Promise<boolean> {
  if (parentLineage === childLineage) return true;
  const [row] = await tx<{ found: boolean }[]>`
    with recursive descendants(lineage_id, depth) as (
      select ${childLineage}::uuid, 0
      union
      select c.sub_assembly_lineage_id, d.depth + 1
      from descendants d
      join assemblies a on a.lineage_id = d.lineage_id
      join assembly_components c on c.assembly_id = a.id
      where c.sub_assembly_lineage_id is not null and d.depth < 10
    )
    select exists (select 1 from descendants where lineage_id = ${parentLineage}::uuid) as found`;
  return row.found;
}
