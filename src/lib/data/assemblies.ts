import "server-only";
import type { Tx } from "@/lib/db";
import type { AssemblyDraft } from "@/lib/assembly-draft";
import type { AssemblySnapshot, ComponentSnapshot } from "@/lib/engine";
import { buildAssemblySnapshot, currentAssemblyIdForLineage, loadAssemblyRows, wouldCreateCycle } from "./snapshots";
import { loadPriceCandidates, resolveLaborRates, resolveProductivity, selectFor, type PricingContext } from "./pricing";

export class AssemblyValidationError extends Error {}

/** Loads an assembly in builder (draft) form. */
export async function loadDraft(tx: Tx, assemblyId: string): Promise<{ draft: AssemblyDraft; meta: { id: string; companyId: string | null; lineageId: string; version: number; status: string } } | null> {
  const loaded = await loadAssemblyRows(tx, assemblyId);
  if (!loaded) return null;
  const { assembly: a, components, modifiers } = loaded;
  const [cat] = await tx<{ name: string | null }[]>`select c.name from assemblies a left join catalog_categories c on c.id = a.category_id where a.id = ${assemblyId}`;
  const itemIds = components.map((c) => c.costItemId).filter((x): x is string => !!x);
  const items = itemIds.length ? await tx<{ id: string; name: string }[]>`select id, name from cost_items where id = any(${itemIds})` : [];
  const prodIds = components.map((c) => c.productivityRateId).filter((x): x is string => !!x);
  const prods = prodIds.length ? await tx<{ id: string; laborHoursPerUnit: number | null }[]>`select id, labor_hours_per_unit from productivity_rates where id = any(${prodIds})` : [];
  const subs = components.map((c) => c.subAssemblyLineageId).filter((x): x is string => !!x);
  const subNames = subs.length ? await tx<{ lineageId: string; name: string }[]>`select distinct on (lineage_id) lineage_id, name from assemblies where lineage_id = any(${subs}) order by lineage_id, version desc` : [];
  return {
    meta: { id: a.id, companyId: a.companyId, lineageId: a.lineageId, version: a.version, status: a.status },
    draft: {
      code: a.code,
      name: a.name,
      tradeKey: a.tradeKey,
      category: cat?.name ?? undefined,
      estimateUnit: a.estimateUnit,
      primaryInput: a.primaryInput,
      description: a.description ?? undefined,
      inputs: a.inputs,
      derived: a.derived,
      components: components.map((c) => ({
        key: c.componentKey,
        name: c.name,
        costType: c.costType,
        costItemId: c.costItemId,
        costItemName: items.find((i) => i.id === c.costItemId)?.name,
        laborRoleId: c.laborRoleId,
        productivityRateId: c.productivityRateId,
        hoursPerUnit: prods.find((p) => p.id === c.productivityRateId)?.laborHoursPerUnit ?? null,
        subAssemblyLineageId: c.subAssemblyLineageId,
        subAssemblyName: subNames.find((s) => s.lineageId === c.subAssemblyLineageId)?.name,
        subAssemblyInputs: c.subAssemblyInputs,
        quantityFormula: c.quantityFormula,
        unit: c.unit,
        wastePercent: c.wastePercent,
        applyWasteToLabor: c.applyWasteToLabor,
        roundUp: c.roundUp,
        isOptional: c.isOptional,
        defaultEnabled: c.defaultEnabled,
        notes: c.notes,
      })),
      modifiers: modifiers.map((m) => ({ key: m.key, label: m.label, description: m.description, options: m.options })),
    },
  };
}

/**
 * Saves an assembly. Editing a PUBLISHED/VERIFIED assembly creates a new
 * version in the same lineage — existing estimates keep their snapshots.
 */
export async function saveAssembly(
  tx: Tx,
  args: { companyId: string | null; userId: string; existingId?: string | null; draft: AssemblyDraft; status: "DRAFT" | "IN_REVIEW" | "VERIFIED" | "PUBLISHED"; sourceAssemblyId?: string | null; demoProductivity?: boolean },
): Promise<{ id: string; version: number }> {
  const d = args.draft;
  let lineageId: string | null = null;
  let version = 1;
  let reuseId: string | null = null;
  if (args.existingId) {
    const [ex] = await tx<{ id: string; lineageId: string; version: number; status: string; companyId: string | null; isCurrent: boolean }[]>`
      select id, lineage_id, version, status, company_id, is_current from assemblies where id = ${args.existingId}`;
    if (!ex) throw new AssemblyValidationError("Assembly not found.");
    if ((ex.companyId ?? null) !== (args.companyId ?? null)) throw new AssemblyValidationError("You can only edit your own assemblies. Duplicate it first.");
    lineageId = ex.lineageId;
    const [{ max }] = await tx<{ max: number }[]>`select max(version)::int as max from assemblies where lineage_id = ${ex.lineageId}`;
    // Reuse an unpublished version instead of stacking drafts on top of each other.
    const [pending] = ex.status === "DRAFT" || ex.status === "IN_REVIEW"
      ? [{ id: ex.id, version: ex.version }]
      : await tx<{ id: string; version: number }[]>`
          select id, version from assemblies where lineage_id = ${ex.lineageId} and status in ('DRAFT', 'IN_REVIEW') and version > ${ex.version}
          order by version desc limit 1`;
    if (pending) {
      reuseId = pending.id;
      version = pending.version;
    } else {
      version = max + 1;
    }
  }
  // Nesting checks.
  for (const c of d.components) {
    if (!c.subAssemblyLineageId) continue;
    if (lineageId && (await wouldCreateCycle(tx, lineageId, c.subAssemblyLineageId))) {
      throw new AssemblyValidationError(`Nesting "${c.subAssemblyName ?? c.name}" would create a circular reference.`);
    }
    const sub = await currentAssemblyIdForLineage(tx, c.subAssemblyLineageId);
    if (!sub) throw new AssemblyValidationError(`Nested assembly for "${c.name}" is not available.`);
  }
  const [div] = await tx<{ id: string }[]>`select id from catalog_divisions where trade_key = ${d.tradeKey}`;
  let categoryId: string | null = null;
  if (d.category && div) {
    const code = `${d.tradeKey}-${d.category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    const [cat] = await tx<{ id: string }[]>`select id from catalog_categories where code = ${code}`;
    categoryId = cat?.id ?? null;
  }

  let assemblyId: string;
  if (reuseId) {
    await tx`update assemblies set code = ${d.code}, name = ${d.name}, description = ${d.description ?? null}, division_id = ${div?.id ?? null}, category_id = ${categoryId},
             trade_key = ${d.tradeKey}, estimate_unit = ${d.estimateUnit}, primary_input = ${d.primaryInput}, inputs = ${tx.json(d.inputs as never)},
             derived = ${tx.json(d.derived as never)}, status = ${args.status}, published_at = case when ${args.status} = 'PUBLISHED' then now() else published_at end
             where id = ${reuseId}`;
    if (args.status === "PUBLISHED") {
      // Two statements: the "one current code" unique index is checked row by row.
      await tx`update assemblies set is_current = false where lineage_id = ${lineageId} and id <> ${reuseId}`;
      await tx`update assemblies set is_current = true where id = ${reuseId}`;
    }
    await tx`delete from assembly_components where assembly_id = ${reuseId}`;
    await tx`delete from assembly_modifiers where assembly_id = ${reuseId}`;
    assemblyId = reuseId;
  } else {
    // A new draft/in-review version must not hide the published one from estimators:
    // the published version stays current until the new version is published.
    const becomesCurrent = !lineageId || args.status === "PUBLISHED";
    if (lineageId && becomesCurrent) await tx`update assemblies set is_current = false where lineage_id = ${lineageId}`;
    const [row] = await tx<{ id: string; lineageId: string }[]>`
      insert into assemblies (company_id, lineage_id, version, code, name, description, division_id, category_id, trade_key, estimate_unit, primary_input, inputs, derived,
        status, is_current, source_assembly_id, created_by, published_at)
      values (${args.companyId}, coalesce(${lineageId}::uuid, gen_random_uuid()), ${version}, ${d.code}, ${d.name}, ${d.description ?? null}, ${div?.id ?? null}, ${categoryId},
        ${d.tradeKey}, ${d.estimateUnit}, ${d.primaryInput}, ${tx.json(d.inputs as never)}, ${tx.json(d.derived as never)}, ${args.status}, ${becomesCurrent}, ${args.sourceAssemblyId ?? null},
        ${args.userId}, ${args.status === "PUBLISHED" ? new Date() : null})
      returning id, lineage_id`;
    assemblyId = row.id;
    lineageId = row.lineageId;
  }

  let order = 0;
  for (const c of d.components) {
    let productivityId: string | null = c.productivityRateId ?? null;
    if (c.costType === "LABOR" && !c.subAssemblyLineageId && c.unit.toUpperCase() !== "HR") {
      // Keep the existing productivity link unless the builder changed the hours.
      let keep = false;
      if (productivityId) {
        const [p] = await tx<{ laborHoursPerUnit: number | null; companyId: string | null }[]>`select labor_hours_per_unit, company_id from productivity_rates where id = ${productivityId}`;
        keep = !!p && (c.hoursPerUnit === undefined || c.hoursPerUnit === p.laborHoursPerUnit);
      }
      if (!keep) {
        const code = `${d.code}.${c.key}.v${version}.${Date.now().toString(36)}`;
        const [p] = await tx<{ id: string }[]>`
          insert into productivity_rates (company_id, activity_code, activity, trade_key, unit, labor_role_id, labor_hours_per_unit, production_rate, source_type, is_demo, confidence, notes)
          values (${args.companyId}, ${code}, ${`${c.name} — ${d.name}`}, ${d.tradeKey}, ${c.unit.toUpperCase()}, ${c.laborRoleId ?? null}, ${c.hoursPerUnit ?? null},
            ${c.hoursPerUnit ? 1 / c.hoursPerUnit : null}, ${args.companyId ? "COMPANY_ENTERED" : args.demoProductivity ? "DEMO" : "INDUSTRY_REFERENCE"},
            ${!args.companyId && !!args.demoProductivity}, ${c.hoursPerUnit ? "LIMITED" : "INSUFFICIENT_DATA"},
            ${args.companyId ? "Entered in the company assembly builder" : "Entered in the Industry assembly builder"})
          returning id`;
        productivityId = p.id;
      }
    } else if (c.costType !== "LABOR") {
      productivityId = null;
    }
    await tx`
      insert into assembly_components (assembly_id, component_key, display_order, name, cost_type, cost_item_id, labor_role_id, productivity_rate_id, sub_assembly_lineage_id,
        sub_assembly_inputs, quantity_formula, unit, waste_percent, apply_waste_to_labor, round_up, is_optional, default_enabled, notes)
      values (${assemblyId}, ${c.key}, ${order++}, ${c.name}, ${c.costType}, ${c.costItemId ?? null}, ${c.laborRoleId ?? null}, ${productivityId}, ${c.subAssemblyLineageId ?? null},
        ${c.subAssemblyInputs ? tx.json(c.subAssemblyInputs) : null}, ${c.quantityFormula}, ${c.unit.toUpperCase()}, ${c.wastePercent}, ${c.applyWasteToLabor ?? false},
        ${c.roundUp ?? false}, ${c.isOptional}, ${c.isOptional ? c.defaultEnabled : true}, ${c.notes ?? null})`;
  }
  let mOrder = 0;
  for (const m of d.modifiers) {
    const [mod] = await tx<{ id: string }[]>`insert into assembly_modifiers (assembly_id, modifier_key, label, description, display_order) values (${assemblyId}, ${m.key}, ${m.label}, ${m.description ?? null}, ${mOrder++}) returning id`;
    let oOrder = 0;
    const hasDefault = m.options.some((o) => o.isDefault);
    for (const [i, o] of m.options.entries()) {
      await tx`insert into modifier_options (modifier_id, option_key, label, is_default, effects, display_order)
               values (${mod.id}, ${o.key}, ${o.label}, ${hasDefault ? !!o.isDefault : i === 0}, ${tx.json(o.effects as never)}, ${oOrder++})`;
    }
  }
  return { id: assemblyId, version };
}

/** Builds a snapshot directly from an unsaved draft for the builder's Test Calculation. */
export async function snapshotFromDraft(tx: Tx, d: AssemblyDraft, ctx: PricingContext): Promise<AssemblySnapshot> {
  const itemIds = [...new Set(d.components.map((c) => c.costItemId).filter((x): x is string => !!x))];
  const roleIds = [...new Set(d.components.map((c) => c.laborRoleId).filter((x): x is string => !!x))];
  const prodIds = [...new Set(d.components.map((c) => c.productivityRateId).filter((x): x is string => !!x))];
  const [candidates, rates, prods] = await Promise.all([loadPriceCandidates(tx, itemIds, ctx), resolveLaborRates(tx, roleIds, ctx), resolveProductivity(tx, prodIds, ctx)]);
  const components: ComponentSnapshot[] = [];
  for (const [i, c] of d.components.entries()) {
    const sc: ComponentSnapshot = {
      key: c.key,
      name: c.name,
      costType: c.costType,
      displayOrder: i,
      quantityFormula: c.quantityFormula,
      unit: c.unit.toUpperCase(),
      wastePercent: c.wastePercent,
      applyWasteToLabor: c.applyWasteToLabor,
      roundUp: c.roundUp,
      isOptional: c.isOptional,
      defaultEnabled: c.isOptional ? c.defaultEnabled : true,
      costItemId: c.costItemId ?? null,
    };
    if (c.subAssemblyLineageId) {
      const subId = await currentAssemblyIdForLineage(tx, c.subAssemblyLineageId);
      if (subId) {
        sc.subAssembly = await buildAssemblySnapshot(tx, subId, ctx);
        sc.subAssemblyInputs = c.subAssemblyInputs ?? {};
      }
    } else if (c.costType === "LABOR") {
      sc.laborRate = c.laborRoleId ? (rates.get(c.laborRoleId) ?? { status: "RATE_REQUIRED" }) : { status: "RATE_REQUIRED" };
      if (c.unit.toUpperCase() !== "HR") {
        if (c.hoursPerUnit !== null && c.hoursPerUnit !== undefined) sc.productivity = { status: "RESOLVED", hoursPerUnit: c.hoursPerUnit, unit: c.unit.toUpperCase(), source: "COMPANY" };
        else if (c.productivityRateId) sc.productivity = prods.get(c.productivityRateId) ?? { status: "PRODUCTIVITY_REQUIRED" };
        else sc.productivity = { status: "PRODUCTIVITY_REQUIRED" };
      }
    } else if (c.costItemId) {
      sc.price = selectFor(candidates.get(c.costItemId), c.unit.toUpperCase(), ctx).resolution;
    } else {
      sc.price = { status: "PRICE_REQUIRED" };
    }
    components.push(sc);
  }
  return {
    assemblyId: "draft",
    code: d.code,
    name: d.name,
    version: 0,
    trade: d.tradeKey,
    estimateUnit: d.estimateUnit,
    primaryInput: d.primaryInput,
    description: d.description,
    inputs: d.inputs,
    derived: d.derived,
    components,
    modifiers: d.modifiers.map((m) => ({ ...m, options: m.options.map((o) => ({ ...o })) })),
    capturedAt: new Date().toISOString(),
  };
}
