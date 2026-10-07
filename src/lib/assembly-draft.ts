import { z } from "zod";
import { COST_TYPES, validateFormula, type ModifierEffect } from "@/lib/engine";

const key = z.string().regex(/^[a-z0-9_]{1,48}$/, "Keys use lowercase letters, numbers and underscores.");

export const DraftInputSchema = z.object({
  key,
  label: z.string().trim().min(1).max(80),
  unit: z.string().trim().min(1).max(12),
  required: z.boolean(),
  defaultValue: z.number().finite().nullable().optional(),
  min: z.number().finite().optional(),
  max: z.number().finite().optional(),
  help: z.string().max(200).optional(),
});

export const DraftDerivedSchema = z.object({ key, label: z.string().trim().min(1).max(80), formula: z.string().trim().min(1).max(500), unit: z.string().max(12).optional() });

export const DraftComponentSchema = z.object({
  key,
  name: z.string().trim().min(1).max(160),
  costType: z.enum(COST_TYPES),
  costItemId: z.string().uuid().nullable().optional(),
  costItemName: z.string().optional(),
  laborRoleId: z.string().uuid().nullable().optional(),
  productivityRateId: z.string().uuid().nullable().optional(),
  hoursPerUnit: z.number().finite().nonnegative().nullable().optional(),
  subAssemblyLineageId: z.string().uuid().nullable().optional(),
  subAssemblyName: z.string().optional(),
  subAssemblyInputs: z.record(z.string(), z.string().max(500)).nullable().optional(),
  quantityFormula: z.string().trim().min(1, "Every component needs a quantity formula.").max(500),
  unit: z.string().trim().min(1).max(12),
  wastePercent: z.number().min(0).max(100),
  applyWasteToLabor: z.boolean().optional(),
  roundUp: z.boolean().optional(),
  isOptional: z.boolean(),
  defaultEnabled: z.boolean(),
  notes: z.string().max(500).nullable().optional(),
});

const EffectSchema = z.object({
  target: z.enum(["LABOR_HOURS", "MATERIAL_QUANTITY", "WASTE_PERCENT", "MATERIAL_COST", "EQUIPMENT_COST", "SUBCONTRACTOR_COST", "COMPONENT_QUANTITY"]),
  operation: z.enum(["MULTIPLY", "ADD"]),
  value: z.number().finite().min(-100).max(100),
  componentKeys: z.array(key).optional(),
});

export const DraftModifierSchema = z.object({
  key,
  label: z.string().trim().min(1).max(80),
  description: z.string().max(300).optional(),
  options: z.array(z.object({ key, label: z.string().trim().min(1).max(80), isDefault: z.boolean().optional(), effects: z.array(EffectSchema).max(10) })).min(1).max(12),
});

export const AssemblyDraftSchema = z
  .object({
    code: z.string().trim().regex(/^[A-Z0-9-]{2,40}$/, "Codes use capital letters, numbers and dashes (e.g. CO-PATIO-PAVER)."),
    name: z.string().trim().min(2).max(160),
    tradeKey: z.string().min(1).max(40),
    category: z.string().max(80).optional(),
    estimateUnit: z.string().trim().min(1).max(12),
    primaryInput: key,
    description: z.string().max(2000).optional(),
    inputs: z.array(DraftInputSchema).min(1, "Add at least one measurement input.").max(20),
    derived: z.array(DraftDerivedSchema).max(20),
    components: z.array(DraftComponentSchema).min(1, "Add at least one component.").max(60),
    modifiers: z.array(DraftModifierSchema).max(10),
  })
  .superRefine((d, ctx) => {
    const inputKeys = d.inputs.map((i) => i.key);
    if (!inputKeys.includes(d.primaryInput)) ctx.addIssue({ code: "custom", message: "The primary input must be one of the measurement inputs." });
    const dupe = (arr: string[]) => arr.find((k, i) => arr.indexOf(k) !== i);
    const vars = [...inputKeys];
    const dupInput = dupe([...inputKeys, ...d.derived.map((x) => x.key)]);
    if (dupInput) ctx.addIssue({ code: "custom", message: `Duplicate variable "${dupInput}".` });
    for (const dv of d.derived) {
      const r = validateFormula(dv.formula, vars);
      if (!r.ok) ctx.addIssue({ code: "custom", message: `Derived "${dv.label}": ${r.error}` });
      vars.push(dv.key);
    }
    const dupComp = dupe(d.components.map((c) => c.key));
    if (dupComp) ctx.addIssue({ code: "custom", message: `Duplicate component key "${dupComp}".` });
    for (const c of d.components) {
      const r = validateFormula(c.quantityFormula, vars);
      if (!r.ok) ctx.addIssue({ code: "custom", message: `Component "${c.name}": ${r.error}` });
      for (const f of Object.values(c.subAssemblyInputs ?? {})) {
        const r2 = validateFormula(f, vars);
        if (!r2.ok) ctx.addIssue({ code: "custom", message: `Component "${c.name}" nested input: ${r2.error}` });
      }
      if (c.costType === "LABOR" && !c.subAssemblyLineageId && !c.laborRoleId) ctx.addIssue({ code: "custom", message: `Labor component "${c.name}" needs a labor role.` });
    }
    const compKeys = new Set(d.components.map((c) => c.key));
    for (const m of d.modifiers) for (const o of m.options) for (const e of o.effects) for (const k of e.componentKeys ?? []) {
      if (!compKeys.has(k)) ctx.addIssue({ code: "custom", message: `Modifier "${m.label}" targets unknown component "${k}".` });
    }
  });

export type AssemblyDraft = z.infer<typeof AssemblyDraftSchema>;
export type DraftComponent = z.infer<typeof DraftComponentSchema>;
export type DraftModifier = z.infer<typeof DraftModifierSchema>;
export type { ModifierEffect };

export function emptyDraft(): AssemblyDraft {
  return {
    code: "CO-NEW-ASSEMBLY",
    name: "",
    tradeKey: "general",
    estimateUnit: "SF",
    primaryInput: "area_sf",
    description: "",
    inputs: [{ key: "area_sf", label: "Area", unit: "SF", required: true }],
    derived: [],
    components: [],
    modifiers: [],
  };
}

