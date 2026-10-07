/**
 * Industry Cost Engine — assembly calculator.
 *
 * Expands an assembly snapshot into component quantities and costs.
 * Pure and deterministic: same snapshot + inputs = same result.
 */
import { evaluateFormula, FormulaError, type VariableScope } from "./formula";
import { conversionFactor, convertUnitPrice, normalizeUnit } from "./units";
import {
  type AppliedModifier,
  type AssemblyResult,
  type AssemblySnapshot,
  type ComponentOverrides,
  type ComponentResult,
  type ComponentSnapshot,
  type CostBreakdown,
  type CostType,
  type EngineIssue,
  type ModifierEffect,
  type ModifierTarget,
  addBreakdown,
  emptyBreakdown,
} from "./types";

export const MAX_NESTING_DEPTH = 5;

export interface CalculateOptions {
  inputs: Record<string, number | null | undefined>;
  modifierSelections?: Record<string, string>;
  overrides?: Record<string, ComponentOverrides>;
  /** Internal: recursion tracking. */
  depth?: number;
  ancestry?: string[];
}

interface ActiveEffect extends ModifierEffect {
  modifierKey: string;
  modifierLabel: string;
  optionLabel: string;
}

const TARGET_COST_TYPES: Record<ModifierTarget, CostType[] | "ANY"> = {
  LABOR_HOURS: ["LABOR"],
  MATERIAL_QUANTITY: ["MATERIAL"],
  WASTE_PERCENT: ["MATERIAL"],
  MATERIAL_COST: ["MATERIAL"],
  EQUIPMENT_COST: ["EQUIPMENT"],
  SUBCONTRACTOR_COST: ["SUBCONTRACTOR"],
  COMPONENT_QUANTITY: "ANY",
};

function effectApplies(effect: ActiveEffect, c: ComponentSnapshot): boolean {
  if (effect.componentKeys && effect.componentKeys.length > 0 && !effect.componentKeys.includes(c.key)) return false;
  const types = TARGET_COST_TYPES[effect.target];
  return types === "ANY" || types.includes(c.costType);
}

function fmt(n: number, digits = 2): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

function money(n: number): string {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function resolveModifierEffects(
  snapshot: AssemblySnapshot,
  selections: Record<string, string> = {},
): ActiveEffect[] {
  const out: ActiveEffect[] = [];
  for (const m of snapshot.modifiers) {
    const selectedKey = selections[m.key];
    const option =
      m.options.find((o) => o.key === selectedKey) ?? m.options.find((o) => o.isDefault) ?? m.options[0];
    if (!option) continue;
    for (const e of option.effects) {
      out.push({ ...e, modifierKey: m.key, modifierLabel: m.label, optionLabel: option.label });
    }
  }
  return out;
}

export function buildVariableScope(
  snapshot: AssemblySnapshot,
  inputs: Record<string, number | null | undefined>,
): { scope: VariableScope; issues: EngineIssue[] } {
  const scope: VariableScope = {};
  const issues: EngineIssue[] = [];
  for (const def of snapshot.inputs) {
    const raw = inputs[def.key];
    const value = raw === undefined || raw === null || Number.isNaN(raw) ? (def.defaultValue ?? null) : raw;
    if (value === null) {
      scope[def.key] = null;
      if (def.required) {
        issues.push({
          code: "MEASUREMENT_REQUIRED",
          variable: def.key,
          message: `Measurement required: ${def.label} (${def.unit})`,
        });
      }
      continue;
    }
    if ((def.min !== undefined && value < def.min) || (def.max !== undefined && value > def.max)) {
      scope[def.key] = null;
      issues.push({
        code: "MEASUREMENT_REQUIRED",
        variable: def.key,
        message: `${def.label} must be between ${def.min ?? "-∞"} and ${def.max ?? "∞"} ${def.unit}`,
      });
      continue;
    }
    scope[def.key] = value;
  }
  for (const d of snapshot.derived) {
    try {
      scope[d.key] = evaluateFormula(d.formula, scope);
    } catch (e) {
      scope[d.key] = null;
      if (e instanceof FormulaError && e.kind !== "MISSING_VARIABLE") {
        issues.push({ code: "FORMULA_ERROR", variable: d.key, message: `${d.label}: ${e.message}` });
      }
    }
  }
  return { scope, issues };
}

function labelFor(snapshot: AssemblySnapshot, variable: string): string {
  const def = snapshot.inputs.find((i) => i.key === variable);
  if (def) return `${def.label} (${def.unit})`;
  const d = snapshot.derived.find((x) => x.key === variable);
  return d ? d.label : variable;
}

function calculateComponent(
  snapshot: AssemblySnapshot,
  c: ComponentSnapshot,
  scope: VariableScope,
  effects: ActiveEffect[],
  ov: ComponentOverrides,
  opts: CalculateOptions,
): ComponentResult {
  const enabled = ov.enabled ?? c.defaultEnabled;
  const base: ComponentResult = {
    key: c.key,
    name: c.name,
    costType: c.costType,
    enabled,
    isOptional: c.isOptional,
    status: "DISABLED",
    unit: c.unit,
    baseQuantity: null,
    wastePercent: 0,
    quantity: null,
    unitCost: null,
    laborHours: null,
    hoursPerUnit: null,
    laborRate: null,
    cost: emptyBreakdown(),
    issues: [],
    explanation: [],
    appliedModifiers: [],
    price: c.price ?? null,
    laborRateInfo: c.laborRate ?? null,
    productivityInfo: c.productivity ?? null,
    usesDemoData: false,
    children: null,
  };
  if (!enabled) {
    base.explanation.push(c.isOptional ? "Optional component — not included." : "Excluded by estimator.");
    return base;
  }
  const issues: EngineIssue[] = [];
  const explain: string[] = [];
  const applied: AppliedModifier[] = [];
  const relevant = effects.filter((e) => effectApplies(e, c));
  const record = (e: ActiveEffect) =>
    applied.push({
      modifierKey: e.modifierKey,
      modifierLabel: e.modifierLabel,
      optionLabel: e.optionLabel,
      target: e.target,
      operation: e.operation,
      value: e.value,
    });
  const factorFor = (target: ModifierTarget): number => {
    let f = 1;
    for (const e of relevant) {
      if (e.target !== target) continue;
      if (e.operation === "MULTIPLY" && e.value !== 1) {
        f *= e.value;
        record(e);
        explain.push(`${e.modifierLabel}: ${e.optionLabel} → ×${fmt(e.value, 3)} ${target.toLowerCase().replace(/_/g, " ")}`);
      }
    }
    return f;
  };

  // 1. Base quantity
  let baseQty: number | null = null;
  if (ov.quantity !== undefined && ov.quantity !== null) {
    baseQty = ov.quantity;
    explain.push(`Quantity overridden by estimator: ${fmt(baseQty)} ${c.unit}`);
  } else {
    try {
      baseQty = evaluateFormula(c.quantityFormula, scope);
      explain.push(`Quantity = ${c.quantityFormula} = ${fmt(baseQty, 4)} ${c.unit}`);
    } catch (e) {
      if (e instanceof FormulaError && e.kind === "MISSING_VARIABLE" && e.variable) {
        issues.push({
          code: "MEASUREMENT_REQUIRED",
          componentKey: c.key,
          variable: e.variable,
          message: `Measurement required: ${labelFor(snapshot, e.variable)}`,
        });
      } else {
        issues.push({
          code: "FORMULA_ERROR",
          componentKey: c.key,
          message: `Formula error in "${c.name}": ${e instanceof Error ? e.message : "invalid formula"}`,
        });
      }
    }
  }
  if (baseQty !== null && baseQty < 0) {
    issues.push({ code: "FORMULA_ERROR", componentKey: c.key, message: `"${c.name}" calculated a negative quantity.` });
    baseQty = null;
  }
  let qty: number | null = baseQty;
  if (qty !== null) {
    const qf = factorFor("COMPONENT_QUANTITY");
    qty *= qf;
  }

  // 2. Waste (material only, or labor when the assembly explicitly says so)
  let waste = ov.wastePercent ?? c.wastePercent ?? 0;
  const wasteApplies = c.costType === "MATERIAL" || (c.costType === "LABOR" && !!c.applyWasteToLabor);
  if (c.costType === "MATERIAL") {
    for (const e of relevant) {
      if (e.target === "WASTE_PERCENT" && e.operation === "ADD" && e.value !== 0) {
        waste += e.value;
        record(e);
        explain.push(`${e.modifierLabel}: ${e.optionLabel} → waste +${fmt(e.value)}%`);
      }
    }
  }
  if (!wasteApplies) waste = 0;
  if (qty !== null && waste > 0) {
    const before = qty;
    qty = qty * (1 + waste / 100);
    explain.push(`Waste ${fmt(waste)}%: ${fmt(before, 4)} → ${fmt(qty, 4)} ${c.unit}`);
  }
  if (qty !== null && c.costType === "MATERIAL") {
    const mf = factorFor("MATERIAL_QUANTITY");
    qty *= mf;
  }
  if (qty !== null && c.roundUp) {
    const r = Math.ceil(qty - 1e-9);
    if (r !== qty) explain.push(`Rounded up to whole ${c.unit}: ${fmt(r)}`);
    qty = r;
  }

  const cost = emptyBreakdown();
  let unitCost: number | null = null;
  let hours: number | null = null;
  let hpu: number | null = null;
  let rate: number | null = null;
  let usesDemo = false;
  let children: AssemblyResult | null = null;

  if (c.subAssembly) {
    // Nested assembly: quantity is the multiplier (e.g. number of gates).
    const ancestry = opts.ancestry ?? [snapshot.assemblyId];
    const depth = (opts.depth ?? 0) + 1;
    if (depth > MAX_NESTING_DEPTH || ancestry.includes(c.subAssembly.assemblyId)) {
      issues.push({
        code: "NESTING_LIMIT",
        componentKey: c.key,
        message: `Nested assembly "${c.subAssembly.name}" creates a circular reference or exceeds ${MAX_NESTING_DEPTH} levels.`,
      });
    } else {
      const childInputs: Record<string, number | null> = {};
      for (const [k, formula] of Object.entries(c.subAssemblyInputs ?? {})) {
        try {
          childInputs[k] = evaluateFormula(formula, scope);
        } catch {
          childInputs[k] = null;
        }
      }
      children = calculateAssembly(c.subAssembly, {
        inputs: childInputs,
        depth,
        ancestry: [...ancestry, c.subAssembly.assemblyId],
      });
      usesDemo = children.usesDemoData;
      for (const ci of children.issues) issues.push({ ...ci, componentKey: c.key, message: `${c.subAssembly.name}: ${ci.message}` });
      if (qty !== null && children.status === "COMPLETE") {
        const t = children.totals;
        const mult = qty;
        cost.material = t.material * mult;
        cost.labor = t.labor * mult;
        cost.equipment = t.equipment * mult;
        cost.subcontractor = t.subcontractor * mult;
        cost.allowance = t.allowance * mult;
        cost.other = t.other * mult;
        cost.laborHours = t.laborHours * mult;
        cost.direct = t.direct * mult;
        explain.push(`Nested assembly ${c.subAssembly.name} v${c.subAssembly.version}: ${money(t.direct)} × ${fmt(mult)} = ${money(cost.direct)}`);
      }
    }
  } else if (c.costType === "LABOR") {
    const isHourly = normalizeUnit(c.unit) === "HR";
    if (isHourly) {
      hpu = 1;
    } else if (ov.hoursPerUnit !== undefined && ov.hoursPerUnit !== null) {
      hpu = ov.hoursPerUnit;
      explain.push(`Productivity overridden: ${fmt(hpu, 4)} hr/${c.unit}`);
    } else if (c.productivity?.status === "RESOLVED" && c.productivity.hoursPerUnit !== undefined) {
      const pu = c.productivity.unit ?? c.unit;
      // hours per `pu` → hours per component unit
      const f = conversionFactor(c.unit, pu);
      if (f === null) {
        issues.push({
          code: "UNIT_MISMATCH",
          componentKey: c.key,
          message: `Productivity for "${c.name}" is per ${pu} but the component is measured in ${c.unit}.`,
        });
      } else {
        hpu = c.productivity.hoursPerUnit * f;
        usesDemo = usesDemo || !!c.productivity.isDemo;
        explain.push(
          `Productivity ${fmt(c.productivity.hoursPerUnit, 4)} hr/${pu} (${c.productivity.source ?? "reference"}${c.productivity.isDemo ? " — DEMO DATA" : ""})`,
        );
      }
    } else {
      issues.push({
        code: "PRODUCTIVITY_REQUIRED",
        componentKey: c.key,
        message: `Productivity required: labor hours per ${c.unit} for "${c.name}"`,
      });
    }
    if (qty !== null && hpu !== null) {
      hours = qty * hpu * factorFor("LABOR_HOURS");
      explain.push(`Labor hours = ${fmt(qty, 4)} ${c.unit} × ${fmt(hpu, 4)} hr = ${fmt(hours, 2)} hr`);
    }
    if (ov.laborRate !== undefined && ov.laborRate !== null) {
      rate = ov.laborRate;
      explain.push(`Labor rate overridden: ${money(rate)}/hr`);
    } else if (c.laborRate?.status === "RESOLVED" && c.laborRate.hourlyCost !== undefined) {
      rate = c.laborRate.hourlyCost;
      usesDemo = usesDemo || !!c.laborRate.isDemo;
      explain.push(
        `Labor rate ${money(rate)}/hr — ${c.laborRate.roleName ?? "labor"} (${c.laborRate.source ?? "reference"}${c.laborRate.isDemo ? " — DEMO DATA" : ""})`,
      );
    } else {
      issues.push({
        code: "LABOR_RATE_REQUIRED",
        componentKey: c.key,
        message: `Labor rate required for ${c.laborRate?.roleName ?? "this labor role"} ("${c.name}")`,
      });
    }
    if (hours !== null && rate !== null) {
      cost.labor = hours * rate;
      cost.laborHours = hours;
      cost.direct = cost.labor;
      explain.push(`Labor cost = ${fmt(hours)} hr × ${money(rate)} = ${money(cost.labor)}`);
    }
  } else {
    if (ov.unitCost !== undefined && ov.unitCost !== null) {
      unitCost = ov.unitCost;
      explain.push(`Unit cost entered by estimator: ${money(unitCost)}/${c.unit}`);
    } else if (c.price?.status === "RESOLVED" && c.price.unitCost !== undefined) {
      const pu = c.price.unit ?? c.unit;
      const converted = convertUnitPrice(c.price.unitCost, pu, c.unit);
      if (converted === null) {
        issues.push({
          code: "UNIT_MISMATCH",
          componentKey: c.key,
          message: `Price for "${c.name}" is per ${pu} but the component is measured in ${c.unit}. Enter a price per ${c.unit}.`,
        });
      } else {
        unitCost = converted;
        usesDemo = usesDemo || !!c.price.isDemo;
        explain.push(
          `Unit cost ${money(c.price.unitCost)}/${pu}${pu !== c.unit ? ` = ${money(converted)}/${c.unit}` : ""} — ${c.price.sourceName ?? c.price.sourceType ?? "source"}${c.price.isDemo ? " (DEMO DATA)" : ""}${c.price.observedAt ? `, ${c.price.observedAt.slice(0, 10)}` : ""}`,
        );
      }
    } else {
      issues.push({ code: "PRICE_REQUIRED", componentKey: c.key, message: `Price required: ${c.name} (per ${c.unit})` });
    }
    if (qty !== null && unitCost !== null) {
      let amount = qty * unitCost;
      const target: ModifierTarget | null =
        c.costType === "MATERIAL"
          ? "MATERIAL_COST"
          : c.costType === "EQUIPMENT"
            ? "EQUIPMENT_COST"
            : c.costType === "SUBCONTRACTOR"
              ? "SUBCONTRACTOR_COST"
              : null;
      if (target) amount *= factorFor(target);
      switch (c.costType) {
        case "MATERIAL":
          cost.material = amount;
          break;
        case "EQUIPMENT":
          cost.equipment = amount;
          break;
        case "SUBCONTRACTOR":
          cost.subcontractor = amount;
          break;
        case "ALLOWANCE":
          cost.allowance = amount;
          break;
        default:
          cost.other = amount;
      }
      cost.direct = amount;
      explain.push(`Cost = ${fmt(qty, 4)} ${c.unit} × ${money(unitCost)} = ${money(amount)}`);
    }
  }

  const incomplete = issues.length > 0;
  return {
    ...base,
    status: incomplete ? "INCOMPLETE" : "COMPLETE",
    baseQuantity: baseQty,
    wastePercent: waste,
    quantity: qty,
    unitCost,
    laborHours: hours,
    hoursPerUnit: hpu,
    laborRate: rate,
    cost: incomplete ? emptyBreakdown() : cost,
    issues,
    explanation: explain,
    appliedModifiers: applied,
    usesDemoData: usesDemo,
    children,
  };
}

export function calculateAssembly(snapshot: AssemblySnapshot, opts: CalculateOptions): AssemblyResult {
  const { scope, issues } = buildVariableScope(snapshot, opts.inputs);
  const effects = resolveModifierEffects(snapshot, opts.modifierSelections);
  const components = [...snapshot.components]
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((c) => calculateComponent(snapshot, c, scope, effects, opts.overrides?.[c.key] ?? {}, opts));
  let totals: CostBreakdown = emptyBreakdown();
  const allIssues = [...issues];
  for (const r of components) {
    totals = addBreakdown(totals, r.cost);
    for (const i of r.issues) {
      // Avoid repeating the same missing measurement once per component.
      if (i.code === "MEASUREMENT_REQUIRED" && allIssues.some((x) => x.code === i.code && x.variable === i.variable)) continue;
      allIssues.push(i);
    }
  }
  const variables: Record<string, number> = {};
  for (const [k, v] of Object.entries(scope)) if (typeof v === "number") variables[k] = v;
  return {
    assemblyCode: snapshot.code,
    assemblyName: snapshot.name,
    version: snapshot.version,
    status: allIssues.length ? "INCOMPLETE" : "COMPLETE",
    variables,
    components,
    totals,
    issues: allIssues,
    usesDemoData: components.some((c) => c.usesDemoData),
  };
}

/** Count of components that need information before the line can be priced. */
export function incompleteComponentCount(r: AssemblyResult): number {
  return r.components.filter((c) => c.status === "INCOMPLETE").length || (r.status === "INCOMPLETE" ? 1 : 0);
}
