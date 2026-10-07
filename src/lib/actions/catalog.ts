"use server";

import { revalidatePath } from "next/cache";
import Papa from "papaparse";
import { z } from "zod";
import { withTenant } from "@/lib/db";
import { requireCompanyAdmin, requireEditor } from "@/lib/auth/context";
import { COST_TYPES, SOURCE_TYPES } from "@/lib/engine";
import { logActivity } from "@/lib/data/estimates";
import { run, UserError, type ActionResult } from "./helpers";

const uuid = z.string().uuid();

async function requireCatalog() {
  const ctx = await requireEditor();
  if (!ctx.can.companyCatalog) throw new UserError("The Company Cost Catalog is included in Solo and above.");
  return ctx;
}

export async function setCompanyCostAction(costItemId: string, input: { unitCost: number | null; unit: string; vendor?: string | null; notes?: string | null }): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireCatalog();
    uuid.parse(costItemId);
    const d = z.object({ unitCost: z.number().finite().nonnegative().nullable(), unit: z.string().trim().min(1).max(12), vendor: z.string().max(160).nullable().optional(), notes: z.string().max(1000).nullable().optional() }).parse(input);
    await withTenant(ctx.user.id, async (tx) => {
      const [item] = await tx<{ name: string }[]>`select name from cost_items where id = ${costItemId}`;
      if (!item) throw new UserError("Item not found.");
      if (d.unitCost === null) {
        await tx`delete from company_cost_items where company_id = ${ctx.company.id} and cost_item_id = ${costItemId}`;
        await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "cost_item", entityId: costItemId, action: "cost_removed", summary: `Removed company cost for ${item.name}` });
        return;
      }
      await tx`insert into company_cost_items (company_id, cost_item_id, unit_cost, unit, vendor, notes, updated_by)
               values (${ctx.company.id}, ${costItemId}, ${d.unitCost}, ${d.unit.toUpperCase()}, ${d.vendor ?? null}, ${d.notes ?? null}, ${ctx.user.id})
               on conflict (company_id, cost_item_id) do update set unit_cost = excluded.unit_cost, unit = excluded.unit, vendor = excluded.vendor, notes = excluded.notes, updated_by = excluded.updated_by`;
      // History is append-only: every saved company cost is also an observation.
      await tx`insert into pricing_observations (cost_item_id, company_id, source_type, price, unit, observed_at, verification_status, created_by, metadata)
               values (${costItemId}, ${ctx.company.id}, 'COMPANY_ENTERED', ${d.unitCost}, ${d.unit.toUpperCase()}, now(), 'VERIFIED', ${ctx.user.id}, ${tx.json({ vendor: d.vendor ?? null })})`;
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "cost_item", entityId: costItemId, action: "cost_saved", summary: `Set company cost for ${item.name}: $${d.unitCost}/${d.unit}` });
    });
    revalidatePath(`/app/catalog/items/${costItemId}`);
    return undefined;
  });
}

const ObservationSchema = z.object({
  sourceType: z.enum(SOURCE_TYPES).refine((s) => s !== "DEMO" && s !== "INDUSTRY_REFERENCE", "Choose a company source type."),
  price: z.number().finite().positive(),
  unit: z.string().trim().min(1).max(12),
  sourceName: z.string().trim().max(160).optional(),
  observedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expirationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  postalCode: z.string().trim().max(12).optional(),
  notes: z.string().max(1000).optional(),
});

/** Records a supplier quote, invoice, PO, etc. as a private company observation (never overwrites history). */
export async function addCompanyObservationAction(costItemId: string, input: z.input<typeof ObservationSchema>): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireCatalog();
    uuid.parse(costItemId);
    const d = ObservationSchema.parse(input);
    await withTenant(ctx.user.id, async (tx) => {
      let sourceId: string | null = null;
      if (d.sourceName) {
        const [existing] = await tx<{ id: string }[]>`select id from pricing_sources where company_id = ${ctx.company.id} and name = ${d.sourceName} and source_type = ${d.sourceType}`;
        sourceId =
          existing?.id ??
          (await tx<{ id: string }[]>`insert into pricing_sources (company_id, name, source_type, verification_status, created_by) values (${ctx.company.id}, ${d.sourceName}, ${d.sourceType}, 'VERIFIED', ${ctx.user.id}) returning id`)[0].id;
      }
      await tx`insert into pricing_observations (cost_item_id, company_id, source_id, source_type, price, unit, observed_at, expiration_date, postal_code, verification_status, created_by, metadata)
               values (${costItemId}, ${ctx.company.id}, ${sourceId}, ${d.sourceType}, ${d.price}, ${d.unit.toUpperCase()}, ${d.observedAt}, ${d.expirationDate || null},
                       ${d.postalCode || null}, 'VERIFIED', ${ctx.user.id}, ${tx.json({ notes: d.notes ?? null })})`;
    });
    revalidatePath(`/app/catalog/items/${costItemId}`);
    return undefined;
  });
}

const CustomItemSchema = z.object({
  name: z.string().trim().min(2).max(200),
  description: z.string().max(2000).optional(),
  costType: z.enum(COST_TYPES),
  unit: z.string().trim().min(1).max(12),
  tradeKey: z.string().max(40).optional(),
  unitCost: z.coerce.number().nonnegative().optional(),
  manufacturer: z.string().max(120).optional(),
  manufacturerPartNumber: z.string().max(80).optional(),
  sku: z.string().max(80).optional(),
  vendor: z.string().max(160).optional(),
  fromSearch: z.string().max(200).optional(),
});

export async function createCustomItemAction(form: FormData): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const ctx = await requireCatalog();
    const raw = Object.fromEntries(form.entries());
    const d = CustomItemSchema.parse({ ...raw, unitCost: raw.unitCost === "" ? undefined : raw.unitCost });
    const id = await withTenant(ctx.user.id, async (tx) => {
      const [div] = d.tradeKey ? await tx<{ id: string }[]>`select id from catalog_divisions where trade_key = ${d.tradeKey}` : [];
      const code = `CO-${Date.now().toString(36).toUpperCase()}`;
      const [row] = await tx<{ id: string }[]>`
        insert into cost_items (company_id, item_code, name, description, division_id, cost_type, default_unit, manufacturer, manufacturer_part_number, sku, created_by)
        values (${ctx.company.id}, ${code}, ${d.name}, ${d.description || null}, ${div?.id ?? null}, ${d.costType}, ${d.unit.toUpperCase()}, ${d.manufacturer || null},
                ${d.manufacturerPartNumber || null}, ${d.sku || null}, ${ctx.user.id}) returning id`;
      if (d.unitCost !== undefined) {
        await tx`insert into company_cost_items (company_id, cost_item_id, unit_cost, unit, vendor, updated_by) values (${ctx.company.id}, ${row.id}, ${d.unitCost}, ${d.unit.toUpperCase()}, ${d.vendor || null}, ${ctx.user.id})`;
        await tx`insert into pricing_observations (cost_item_id, company_id, source_type, price, unit, verification_status, created_by) values (${row.id}, ${ctx.company.id}, 'COMPANY_ENTERED', ${d.unitCost}, ${d.unit.toUpperCase()}, 'VERIFIED', ${ctx.user.id})`;
      }
      if (d.fromSearch) {
        await tx`update catalog_missing_item_requests set custom_item_created = true, custom_item_id = ${row.id}
                 where company_id = ${ctx.company.id} and normalized_query = ${d.fromSearch.toLowerCase().trim()} and not custom_item_created`;
      }
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "cost_item", entityId: row.id, action: "created", summary: `Created custom item ${d.name}` });
      return row.id;
    });
    revalidatePath("/app/catalog");
    return { id };
  });
}

export interface ImportResult {
  updated: number;
  created: number;
  skipped: { row: number; reason: string }[];
}

/**
 * Company cost CSV import. Columns: item_code (or name), unit_cost, unit, vendor, notes.
 * Rows that match no item are reported, never silently created or merged.
 */
export async function importCompanyCostsAction(form: FormData): Promise<ActionResult<ImportResult>> {
  return run(async () => {
    const ctx = await requireCatalog();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Choose a CSV file.");
    if (file.size > 5 * 1024 * 1024) throw new UserError("CSV must be under 5 MB.");
    const text = await file.text();
    const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, "_") });
    if (!parsed.meta.fields?.includes("unit_cost")) throw new UserError("The CSV needs a unit_cost column (plus item_code or name).");
    const result: ImportResult = { updated: 0, created: 0, skipped: [] };
    await withTenant(ctx.user.id, async (tx) => {
      for (const [i, r] of parsed.data.slice(0, 5000).entries()) {
        const cost = Number(String(r.unit_cost ?? "").replace(/[$,]/g, ""));
        if (!Number.isFinite(cost) || cost < 0) {
          result.skipped.push({ row: i + 2, reason: "Invalid unit_cost" });
          continue;
        }
        const code = r.item_code?.trim();
        const name = r.name?.trim();
        const [item] = code
          ? await tx<{ id: string; defaultUnit: string }[]>`select id, default_unit from cost_items where item_code = ${code} and (company_id is null or company_id = ${ctx.company.id}) limit 1`
          : name
            ? await tx<{ id: string; defaultUnit: string }[]>`select id, default_unit from cost_items where lower(name) = lower(${name}) and (company_id is null or company_id = ${ctx.company.id}) limit 2`
            : [];
        if (!item) {
          result.skipped.push({ row: i + 2, reason: `No catalog item matches ${code ? `code ${code}` : `name "${name ?? ""}"`}` });
          continue;
        }
        const unit = (r.unit?.trim() || item.defaultUnit).toUpperCase().slice(0, 12);
        const [prev] = await tx`select 1 from company_cost_items where company_id = ${ctx.company.id} and cost_item_id = ${item.id}`;
        await tx`insert into company_cost_items (company_id, cost_item_id, unit_cost, unit, vendor, notes, updated_by)
                 values (${ctx.company.id}, ${item.id}, ${cost}, ${unit}, ${r.vendor?.trim() || null}, ${r.notes?.trim() || null}, ${ctx.user.id})
                 on conflict (company_id, cost_item_id) do update set unit_cost = excluded.unit_cost, unit = excluded.unit, vendor = excluded.vendor, notes = excluded.notes, updated_by = excluded.updated_by`;
        await tx`insert into pricing_observations (cost_item_id, company_id, source_type, price, unit, verification_status, created_by, metadata)
                 values (${item.id}, ${ctx.company.id}, 'COMPANY_ENTERED', ${cost}, ${unit}, 'VERIFIED', ${ctx.user.id}, ${tx.json({ via: "csv_import" })})`;
        if (prev) result.updated++;
        else result.created++;
      }
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "catalog", action: "import", summary: `Imported company costs: ${result.created} new, ${result.updated} updated, ${result.skipped.length} skipped` });
    });
    revalidatePath("/app/catalog");
    return result;
  });
}

const LaborSchema = z.object({
  baseWage: z.number().finite().nonnegative().max(1000),
  payrollBurdenPct: z.number().min(0).max(100),
  workersCompPct: z.number().min(0).max(100),
  benefitsPerHour: z.number().min(0).max(500),
  otherBurdenPct: z.number().min(0).max(100),
  notes: z.string().max(500).optional(),
});

export async function setCompanyLaborRateAction(laborRoleId: string, input: z.input<typeof LaborSchema> | null): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireCompanyAdmin();
    uuid.parse(laborRoleId);
    await withTenant(ctx.user.id, async (tx) => {
      if (input === null) {
        await tx`delete from company_labor_rates where company_id = ${ctx.company.id} and labor_role_id = ${laborRoleId}`;
        return;
      }
      const d = LaborSchema.parse(input);
      await tx`insert into company_labor_rates (company_id, labor_role_id, base_wage, payroll_burden_pct, workers_comp_pct, benefits_per_hour, other_burden_pct, notes, updated_by)
               values (${ctx.company.id}, ${laborRoleId}, ${d.baseWage}, ${d.payrollBurdenPct}, ${d.workersCompPct}, ${d.benefitsPerHour}, ${d.otherBurdenPct}, ${d.notes ?? null}, ${ctx.user.id})
               on conflict (company_id, labor_role_id) do update set base_wage = excluded.base_wage, payroll_burden_pct = excluded.payroll_burden_pct,
                 workers_comp_pct = excluded.workers_comp_pct, benefits_per_hour = excluded.benefits_per_hour, other_burden_pct = excluded.other_burden_pct,
                 notes = excluded.notes, updated_by = excluded.updated_by, effective_date = current_date`;
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "labor", entityId: laborRoleId, action: "rate_saved", summary: "Updated company labor rate" });
    });
    revalidatePath("/app/settings/labor");
    return undefined;
  });
}

export async function createLaborRoleAction(name: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireCompanyAdmin();
    const n = z.string().trim().min(2).max(80).parse(name);
    await withTenant(ctx.user.id, (tx) => tx`insert into labor_roles (company_id, code, name) values (${ctx.company.id}, ${`CO-${n.toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 30)}`}, ${n})`);
    revalidatePath("/app/settings/labor");
    return undefined;
  });
}

export async function setCompanyProductivityAction(productivityRateId: string, hoursPerUnit: number | null, notes?: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    uuid.parse(productivityRateId);
    await withTenant(ctx.user.id, async (tx) => {
      if (hoursPerUnit === null) {
        await tx`delete from company_productivity_rates where company_id = ${ctx.company.id} and productivity_rate_id = ${productivityRateId}`;
        return;
      }
      const h = z.number().finite().nonnegative().max(10000).parse(hoursPerUnit);
      await tx`insert into company_productivity_rates (company_id, productivity_rate_id, labor_hours_per_unit, notes, updated_by)
               values (${ctx.company.id}, ${productivityRateId}, ${h}, ${notes ?? null}, ${ctx.user.id})
               on conflict (company_id, productivity_rate_id) do update set labor_hours_per_unit = excluded.labor_hours_per_unit, notes = excluded.notes, updated_by = excluded.updated_by`;
    });
    revalidatePath("/app/settings/labor");
    return undefined;
  });
}
