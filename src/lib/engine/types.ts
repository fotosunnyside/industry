/**
 * Industry Cost Engine — shared types.
 *
 * The Cost Engine is deterministic. It never calls AI, never fetches data and
 * never invents values. Everything it needs is passed in as a snapshot, and
 * everything it can't calculate is reported back as an explicit issue
 * (PRICE REQUIRED, PRODUCTIVITY REQUIRED, MEASUREMENT REQUIRED, ...).
 */

export const COST_TYPES = [
  "MATERIAL",
  "LABOR",
  "EQUIPMENT",
  "SUBCONTRACTOR",
  "ALLOWANCE",
  "OTHER",
] as const;
export type CostType = (typeof COST_TYPES)[number];

export const SOURCE_TYPES = [
  "INDUSTRY_REFERENCE",
  "MANUFACTURER",
  "SUPPLIER",
  "RETAIL_REFERENCE",
  "PUBLIC_DATA",
  "COMPANY_ENTERED",
  "CONTRACTOR_QUOTE",
  "SUBCONTRACTOR_QUOTE",
  "PURCHASE_ORDER",
  "INVOICE",
  "COMPLETED_JOB_ACTUAL",
  "EXTERNAL_PROVIDER",
  "DEMO",
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

/** Price-selection tiers, highest preference first. */
export const PRICE_TIERS = [
  "PROJECT_OVERRIDE",
  "COMPANY_ACTUAL",
  "COMPANY_SAVED",
  "COMPANY_SUPPLIER_RECENT",
  "VERIFIED_LOCAL",
  "REGIONAL_REFERENCE",
  "NATIONAL_REFERENCE",
  "DEMO_FALLBACK",
] as const;
export type PriceTier = (typeof PRICE_TIERS)[number];

export const CONFIDENCE_LEVELS = ["HIGH", "MEDIUM", "LIMITED", "INSUFFICIENT_DATA"] as const;
export type ConfidenceLevel = (typeof CONFIDENCE_LEVELS)[number];

export type IssueCode =
  | "MEASUREMENT_REQUIRED"
  | "PRICE_REQUIRED"
  | "PRODUCTIVITY_REQUIRED"
  | "LABOR_RATE_REQUIRED"
  | "FORMULA_ERROR"
  | "UNIT_MISMATCH"
  | "NESTING_LIMIT";

export interface EngineIssue {
  code: IssueCode;
  message: string;
  componentKey?: string;
  variable?: string;
}

export interface InputVariableDef {
  key: string;
  label: string;
  unit: string;
  required: boolean;
  defaultValue?: number | null;
  min?: number;
  max?: number;
  help?: string;
}

export interface DerivedVariableDef {
  key: string;
  label: string;
  formula: string;
  unit?: string;
}

/** A price the engine is allowed to use, with full provenance. */
export interface PriceResolution {
  status: "RESOLVED" | "PRICE_REQUIRED";
  unitCost?: number;
  unit?: string;
  tier?: PriceTier;
  sourceType?: SourceType;
  sourceName?: string;
  observationId?: string | null;
  observedAt?: string | null;
  regionName?: string | null;
  isDemo?: boolean;
  confidence?: ConfidenceLevel;
  note?: string;
}

export interface LaborRateResolution {
  status: "RESOLVED" | "RATE_REQUIRED";
  roleId?: string;
  roleCode?: string;
  roleName?: string;
  hourlyCost?: number;
  source?: "COMPANY" | "REFERENCE" | "DEMO" | "PROJECT_OVERRIDE";
  isDemo?: boolean;
  note?: string;
}

export interface ProductivityResolution {
  status: "RESOLVED" | "PRODUCTIVITY_REQUIRED";
  productivityId?: string;
  activityCode?: string;
  activity?: string;
  /** Labor hours per one unit of work. */
  hoursPerUnit?: number;
  unit?: string;
  crew?: string | null;
  source?: "COMPANY" | "REFERENCE" | "DEMO" | "PROJECT_OVERRIDE";
  isDemo?: boolean;
  note?: string;
}

export type ModifierTarget =
  | "LABOR_HOURS"
  | "MATERIAL_QUANTITY"
  | "WASTE_PERCENT"
  | "MATERIAL_COST"
  | "EQUIPMENT_COST"
  | "SUBCONTRACTOR_COST"
  | "COMPONENT_QUANTITY";

export interface ModifierEffect {
  target: ModifierTarget;
  /** MULTIPLY: value is a factor (1.25 = +25%). ADD: value is added (waste in percentage points). */
  operation: "MULTIPLY" | "ADD";
  value: number;
  /** Restrict the effect to specific components. Empty/undefined = every component the target logically applies to. */
  componentKeys?: string[];
}

export interface ModifierOptionSnapshot {
  key: string;
  label: string;
  isDefault?: boolean;
  effects: ModifierEffect[];
}

export interface ModifierSnapshot {
  key: string;
  label: string;
  description?: string;
  options: ModifierOptionSnapshot[];
}

export interface ComponentOverrides {
  quantity?: number | null;
  unitCost?: number | null;
  hoursPerUnit?: number | null;
  laborRate?: number | null;
  wastePercent?: number | null;
  enabled?: boolean | null;
}

export interface ComponentSnapshot {
  key: string;
  name: string;
  costType: CostType;
  displayOrder: number;
  quantityFormula: string;
  unit: string;
  wastePercent: number;
  /** Waste is a material concept. Labor never uses waste unless the assembly explicitly says so. */
  applyWasteToLabor?: boolean;
  /** Round the final quantity up to a whole unit (whole sheets, bundles, bags…). */
  roundUp?: boolean;
  isOptional: boolean;
  defaultEnabled: boolean;
  notes?: string | null;
  costItemId?: string | null;
  costItemCode?: string | null;
  equipmentItemId?: string | null;
  price?: PriceResolution | null;
  laborRate?: LaborRateResolution | null;
  productivity?: ProductivityResolution | null;
  subAssembly?: AssemblySnapshot | null;
  /** Formulas (in the parent's variable scope) that feed the sub-assembly's inputs. */
  subAssemblyInputs?: Record<string, string> | null;
}

export interface AssemblySnapshot {
  assemblyId: string;
  code: string;
  name: string;
  version: number;
  status?: string;
  trade: string;
  estimateUnit: string;
  primaryInput: string;
  description?: string | null;
  inputs: InputVariableDef[];
  derived: DerivedVariableDef[];
  components: ComponentSnapshot[];
  modifiers: ModifierSnapshot[];
  capturedAt: string;
}

export interface CostBreakdown {
  material: number;
  labor: number;
  equipment: number;
  subcontractor: number;
  allowance: number;
  other: number;
  direct: number;
  laborHours: number;
}

export interface AppliedModifier {
  modifierKey: string;
  modifierLabel: string;
  optionLabel: string;
  target: ModifierTarget;
  operation: "MULTIPLY" | "ADD";
  value: number;
}

export interface ComponentResult {
  key: string;
  name: string;
  costType: CostType;
  enabled: boolean;
  isOptional: boolean;
  status: "COMPLETE" | "INCOMPLETE" | "DISABLED";
  unit: string;
  baseQuantity: number | null;
  wastePercent: number;
  quantity: number | null;
  unitCost: number | null;
  laborHours: number | null;
  hoursPerUnit: number | null;
  laborRate: number | null;
  cost: CostBreakdown;
  issues: EngineIssue[];
  explanation: string[];
  appliedModifiers: AppliedModifier[];
  price?: PriceResolution | null;
  laborRateInfo?: LaborRateResolution | null;
  productivityInfo?: ProductivityResolution | null;
  usesDemoData: boolean;
  children?: AssemblyResult | null;
}

export interface AssemblyResult {
  assemblyCode: string;
  assemblyName: string;
  version: number;
  status: "COMPLETE" | "INCOMPLETE";
  variables: Record<string, number>;
  components: ComponentResult[];
  totals: CostBreakdown;
  issues: EngineIssue[];
  usesDemoData: boolean;
}

export type PricingMethod = "MARKUP" | "MARGIN";
export type TaxBasis = "SELLING_PRICE" | "MATERIALS" | "NONE";

export interface PricingSettings {
  overheadPercent: number;
  pricingMethod: PricingMethod;
  markupPercent: number;
  marginPercent: number;
  taxPercent: number;
  taxBasis: TaxBasis;
}

export interface EstimateTotals extends CostBreakdown {
  overhead: number;
  costWithOverhead: number;
  profit: number;
  sellingPrice: number;
  tax: number;
  customerPrice: number;
  grossMarginPercent: number;
  effectiveMarkupPercent: number;
  pricingMethod: PricingMethod;
  incompleteItems: number;
  usesDemoData: boolean;
}

export function emptyBreakdown(): CostBreakdown {
  return { material: 0, labor: 0, equipment: 0, subcontractor: 0, allowance: 0, other: 0, direct: 0, laborHours: 0 };
}

export function addBreakdown(a: CostBreakdown, b: CostBreakdown): CostBreakdown {
  return {
    material: a.material + b.material,
    labor: a.labor + b.labor,
    equipment: a.equipment + b.equipment,
    subcontractor: a.subcontractor + b.subcontractor,
    allowance: a.allowance + b.allowance,
    other: a.other + b.other,
    direct: a.direct + b.direct,
    laborHours: a.laborHours + b.laborHours,
  };
}
