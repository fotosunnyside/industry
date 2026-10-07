/**
 * Compact definitions for the starter Industry Cost Catalog.
 *
 * IMPORTANT: Assemblies are STRUCTURAL (scope, components, formulas, units).
 * Any price or productivity number in this seed is DEMO DATA — fictional,
 * clearly labeled, and never presented as authoritative. Items without a
 * demo price display PRICE REQUIRED. No proprietary database was used.
 */
import type { CostType, DerivedVariableDef, InputVariableDef, ModifierEffect } from "@/lib/engine";

export interface SeedItem {
  code: string;
  name: string;
  trade: string;
  costType: CostType;
  unit: string;
  demoPrice: number | null;
  description?: string;
  manufacturer?: string;
  productFamily?: string;
  packageQuantity?: number;
  packageUnit?: string;
  coverageQuantity?: number;
  coverageUnit?: string;
  dimensions?: string;
  aliases?: string[];
}

export interface SeedLaborRole {
  code: string;
  name: string;
  trade: string;
  /** DEMO base wage ($/hr) — fictional. */
  demoWage: number;
}

export interface SeedComponent {
  key: string;
  name: string;
  type: CostType;
  item?: string;
  role?: string;
  /** DEMO labor hours per unit; null → PRODUCTIVITY REQUIRED. */
  hours?: number | null;
  formula: string;
  unit: string;
  waste?: number;
  optional?: boolean;
  enabled?: boolean;
  roundUp?: boolean;
  wasteToLabor?: boolean;
  sub?: string;
  subInputs?: Record<string, string>;
  notes?: string;
}

export interface SeedModifier {
  key: string;
  label: string;
  description?: string;
  options: { key: string; label: string; isDefault?: boolean; effects: ModifierEffect[] }[];
}

export interface SeedAssembly {
  code: string;
  name: string;
  trade: string;
  category: string;
  unit: string;
  primary: string;
  description: string;
  inputs: InputVariableDef[];
  derived?: DerivedVariableDef[];
  components: SeedComponent[];
  modifiers?: SeedModifier[];
  tags?: string[];
}

export const items: SeedItem[] = [];
export const assemblies: SeedAssembly[] = [];

export function item(
  code: string,
  name: string,
  trade: string,
  costType: CostType,
  unit: string,
  demoPrice: number | null,
  extra: Partial<SeedItem> = {},
): string {
  if (!items.some((i) => i.code === code)) items.push({ code, name, trade, costType, unit, demoPrice, ...extra });
  return code;
}

export function asm(a: SeedAssembly): void {
  if (assemblies.some((x) => x.code === a.code)) throw new Error(`Duplicate assembly ${a.code}`);
  assemblies.push(a);
}

export const inp = (key: string, label: string, unit: string, o: Partial<InputVariableDef> = {}): InputVariableDef => ({
  key,
  label,
  unit,
  required: true,
  ...o,
});

export const der = (key: string, label: string, formula: string, unit?: string): DerivedVariableDef => ({ key, label, formula, unit });

export const mat = (key: string, name: string, itemCode: string, formula: string, unit: string, o: Partial<SeedComponent> = {}): SeedComponent => ({
  key,
  name,
  type: "MATERIAL",
  item: itemCode,
  formula,
  unit,
  ...o,
});

export const lab = (key: string, name: string, role: string, hours: number | null, formula: string, unit: string, o: Partial<SeedComponent> = {}): SeedComponent => ({
  key,
  name,
  type: "LABOR",
  role,
  hours,
  formula,
  unit,
  ...o,
});

export const eqp = (key: string, name: string, itemCode: string, formula: string, unit: string, o: Partial<SeedComponent> = {}): SeedComponent => ({
  key,
  name,
  type: "EQUIPMENT",
  item: itemCode,
  formula,
  unit,
  ...o,
});

export const subc = (key: string, name: string, itemCode: string, formula: string, unit: string, o: Partial<SeedComponent> = {}): SeedComponent => ({
  key,
  name,
  type: "SUBCONTRACTOR",
  item: itemCode,
  formula,
  unit,
  ...o,
});

export const alw = (key: string, name: string, itemCode: string, formula: string, unit: string, o: Partial<SeedComponent> = {}): SeedComponent => ({
  key,
  name,
  type: "ALLOWANCE",
  item: itemCode,
  formula,
  unit,
  ...o,
});

export const oth = (key: string, name: string, itemCode: string, formula: string, unit: string, o: Partial<SeedComponent> = {}): SeedComponent => ({
  key,
  name,
  type: "OTHER",
  item: itemCode,
  formula,
  unit,
  ...o,
});

export const nest = (key: string, name: string, assemblyCode: string, formula: string, subInputs: Record<string, string>): SeedComponent => ({
  key,
  name,
  type: "MATERIAL",
  sub: assemblyCode,
  subInputs,
  formula,
  unit: "EA",
});

/** Common modifier: labor multiplier with named options. */
export function laborModifier(key: string, label: string, options: [string, string, number][], componentKeys?: string[]): SeedModifier {
  return {
    key,
    label,
    options: options.map(([k, l, f], i) => ({
      key: k,
      label: l,
      isDefault: i === 0,
      effects: f === 1 ? [] : [{ target: "LABOR_HOURS", operation: "MULTIPLY", value: f, componentKeys }],
    })),
  };
}

export function wasteModifier(key: string, label: string, options: [string, string, number][], componentKeys?: string[]): SeedModifier {
  return {
    key,
    label,
    options: options.map(([k, l, add], i) => ({
      key: k,
      label: l,
      isDefault: i === 0,
      effects: add === 0 ? [] : [{ target: "WASTE_PERCENT", operation: "ADD", value: add, componentKeys }],
    })),
  };
}

export const OCCUPIED = laborModifier("occupied", "Occupied property", [
  ["vacant", "Vacant / unoccupied", 1],
  ["occupied", "Occupied — work around residents", 1.15],
]);

export const ACCESS = laborModifier("access", "Site access", [
  ["easy", "Easy access", 1],
  ["limited", "Limited access", 1.15],
  ["difficult", "Difficult access (stairs, long carry)", 1.3],
]);
