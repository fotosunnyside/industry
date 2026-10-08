"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import readXlsx from "read-excel-file/node";
import { withTenant, type Tx } from "@/lib/db";
import { AuthorizationError, getCurrentUser, type CurrentUser } from "@/lib/auth/context";
import { AssemblyDraftSchema, type AssemblyDraft } from "@/lib/assembly-draft";
import { AssemblyValidationError, saveAssembly } from "@/lib/data/assemblies";
import { COST_TYPES, SOURCE_TYPES, normalizeUnit } from "@/lib/engine";
import {
  IMPORT_TARGETS,
  detectFormat,
  flagPriceOutliers,
  parseCsv,
  parseJson,
  sheetToTable,
  suggestMapping,
  validateRows,
  type ImportTarget,
  type ParsedTable,
  type ValidatedRow,
} from "@/lib/imports";
import { run, UserError, type ActionResult } from "./helpers";

/**
 * Industry Data console actions. Every action re-checks platform-admin status
 * and runs under withTenant(), so Row Level Security (is_platform_admin()) is
 * the second line of defense.
 */
async function requireAdmin(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthorizationError("Please sign in.");
  if (!user.isPlatformAdmin) throw new AuthorizationError("Industry admin access required.");
  return user;
}

function admin<T>(fn: (tx: Tx, user: CurrentUser) => Promise<T>, revalidate?: string): Promise<ActionResult<T>> {
  return run(async () => {
    const user = await requireAdmin();
    const out = await withTenant(user.id, (tx) =>
      fn(tx, user).catch((e) => {
        if (e instanceof AssemblyValidationError) throw new UserError(e.message);
        throw e;
      }),
    );
    if (revalidate) revalidatePath(revalidate, "layout");
    return out;
  });
}

const uuid = z.string().uuid();
const opt = (max = 500) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const fields = (form: FormData) => Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;

// ---------------------------------------------------------------- Assemblies

export async function saveIndustryAssemblyAction(existingId: string | null, draft: AssemblyDraft, status: string): Promise<ActionResult<{ id: string; version: number }>> {
  return admin(async (tx, user) => {
    const s = z.enum(["DRAFT", "IN_REVIEW", "VERIFIED", "PUBLISHED"]).parse(status);
    const d = AssemblyDraftSchema.parse(draft);
    if (d.code.startsWith("CO-")) throw new UserError("The CO- prefix is reserved for company assemblies.");
    return saveAssembly(tx, { companyId: null, userId: user.id, existingId, draft: d, status: s });
  }, "/admin/assemblies");
}

export async function setAssemblyStatusAction(id: string, status: string): Promise<ActionResult> {
  return admin(async (tx) => {
    uuid.parse(id);
    const s = z.enum(["DRAFT", "IN_REVIEW", "VERIFIED", "PUBLISHED", "DEPRECATED"]).parse(status);
    const [a] = await tx<{ lineageId: string; companyId: string | null }[]>`select lineage_id, company_id from assemblies where id = ${id}`;
    if (!a || a.companyId) throw new UserError("Industry assembly not found.");
    if (s === "PUBLISHED") {
      await tx`update assemblies set is_current = false where lineage_id = ${a.lineageId} and id <> ${id}`;
      await tx`update assemblies set status = 'PUBLISHED', is_current = true, published_at = now() where id = ${id}`;
    } else {
      await tx`update assemblies set status = ${s} where id = ${id}`;
    }
    return undefined;
  }, "/admin/assemblies");
}

// ---------------------------------------------------------------- Catalog structure

export async function saveDivisionAction(id: string | null, form: FormData): Promise<ActionResult> {
  return admin(async (tx) => {
    const d = z.object({ code: z.string().trim().regex(/^[0-9A-Z-]{1,10}$/, "Use a short code like 07."), name: z.string().trim().min(2).max(120), tradeKey: z.string().trim().min(2).max(40), description: opt(), displayOrder: z.coerce.number().int().min(0).max(999) }).parse(fields(form));
    if (id) await tx`update catalog_divisions set code = ${d.code}, name = ${d.name}, trade_key = ${d.tradeKey}, description = ${d.description}, display_order = ${d.displayOrder} where id = ${uuid.parse(id)}`;
    else await tx`insert into catalog_divisions (code, name, trade_key, description, display_order) values (${d.code}, ${d.name}, ${d.tradeKey}, ${d.description}, ${d.displayOrder})`;
    return undefined;
  }, "/admin/catalog");
}

export async function saveCategoryAction(form: FormData): Promise<ActionResult> {
  return admin(async (tx) => {
    const d = z.object({ divisionId: uuid, code: z.string().trim().regex(/^[a-z0-9-]{2,60}$/, "Use lowercase letters, numbers and dashes."), name: z.string().trim().min(2).max(120) }).parse(fields(form));
    await tx`insert into catalog_categories (division_id, code, name) values (${d.divisionId}, ${d.code}, ${d.name})`;
    return undefined;
  }, "/admin/catalog");
}

// ---------------------------------------------------------------- Products / materials

const ItemSchema = z.object({
  itemCode: z.string().trim().regex(/^[A-Z0-9][A-Z0-9-]{1,59}$/, "Item codes use capitals, numbers and dashes."),
  name: z.string().trim().min(2).max(200),
  description: opt(2000),
  costType: z.enum(COST_TYPES),
  defaultUnit: z.string().trim().min(1).max(12).transform(normalizeUnit),
  divisionId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  manufacturer: opt(120),
  manufacturerPartNumber: opt(120),
  sku: opt(80),
  upc: opt(40),
  productFamily: opt(120),
  material: opt(120),
  dimensions: opt(120),
  status: z.enum(["ACTIVE", "DRAFT", "IN_REVIEW", "DEPRECATED"]),
});

export async function saveCostItemAction(id: string | null, form: FormData): Promise<ActionResult<{ id: string }>> {
  return admin(async (tx, user) => {
    const d = ItemSchema.parse(fields(form));
    if (d.itemCode.startsWith("CO-")) throw new UserError("The CO- prefix is reserved for company items.");
    if (id) {
      const [row] = await tx<{ id: string }[]>`
        update cost_items set item_code = ${d.itemCode}, name = ${d.name}, description = ${d.description}, cost_type = ${d.costType}, default_unit = ${d.defaultUnit},
          division_id = ${d.divisionId}, manufacturer = ${d.manufacturer}, manufacturer_part_number = ${d.manufacturerPartNumber}, sku = ${d.sku}, upc = ${d.upc},
          product_family = ${d.productFamily}, material = ${d.material}, dimensions = ${d.dimensions}, status = ${d.status}
        where id = ${uuid.parse(id)} and company_id is null returning id`;
      if (!row) throw new UserError("Industry item not found.");
      return { id: row.id };
    }
    const [row] = await tx<{ id: string }[]>`
      insert into cost_items (item_code, name, description, cost_type, default_unit, division_id, manufacturer, manufacturer_part_number, sku, upc, product_family, material, dimensions, status, created_by)
      values (${d.itemCode}, ${d.name}, ${d.description}, ${d.costType}, ${d.defaultUnit}, ${d.divisionId}, ${d.manufacturer}, ${d.manufacturerPartNumber}, ${d.sku}, ${d.upc},
        ${d.productFamily}, ${d.material}, ${d.dimensions}, ${d.status}, ${user.id}) returning id`;
    return { id: row.id };
  }, "/admin/items");
}

export async function addAliasAction(costItemId: string, alias: string): Promise<ActionResult> {
  return admin(async (tx) => {
    const a = z.string().trim().min(2).max(160).parse(alias);
    await tx`insert into cost_item_aliases (cost_item_id, alias, source) values (${uuid.parse(costItemId)}, ${a}, 'ADMIN') on conflict do nothing`;
    return undefined;
  }, "/admin/items");
}

export async function removeAliasAction(aliasId: string): Promise<ActionResult> {
  return admin(async (tx) => {
    await tx`delete from cost_item_aliases where id = ${uuid.parse(aliasId)}`;
    return undefined;
  }, "/admin/items");
}

const ObservationSchema = z.object({
  price: z.coerce.number().finite().nonnegative().max(10_000_000),
  unit: z.string().trim().min(1).max(12).transform(normalizeUnit),
  sourceId: uuid,
  regionId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  postalCode: opt(12),
  observedAt: z.string().trim().min(8).max(30),
  effectiveDate: opt(10),
  expirationDate: opt(10),
  verificationStatus: z.enum(["UNVERIFIED", "VERIFIED"]),
  sampleCount: z.coerce.number().int().min(1).max(100000).default(1),
  notes: opt(500),
});

/** Adds a reference price observation. Observations are append-only — history is never edited. */
export async function addObservationAction(costItemId: string, form: FormData): Promise<ActionResult> {
  return admin(async (tx, user) => {
    const d = ObservationSchema.parse(fields(form));
    const [src] = await tx<{ sourceType: string; isDemo: boolean }[]>`select source_type, is_demo from pricing_sources where id = ${d.sourceId} and company_id is null`;
    if (!src) throw new UserError("Choose an Industry pricing source.");
    const observedAt = new Date(d.observedAt);
    if (Number.isNaN(observedAt.getTime())) throw new UserError("Enter a valid observed date.");
    await tx`
      insert into pricing_observations (cost_item_id, source_id, source_type, price, unit, region_id, postal_code, observed_at, effective_date, expiration_date,
        verification_status, sample_count, is_demo, metadata, created_by)
      values (${uuid.parse(costItemId)}, ${d.sourceId}, ${src.sourceType}, ${d.price}, ${d.unit}, ${d.regionId}, ${d.postalCode}, ${observedAt}, ${d.effectiveDate}, ${d.expirationDate},
        ${d.verificationStatus}, ${d.sampleCount}, ${src.isDemo || src.sourceType === "DEMO"}, ${tx.json({ notes: d.notes, enteredVia: "admin" })}, ${user.id})`;
    return undefined;
  }, "/admin");
}

/** Verification status is the only field an admin may change on an observation. */
export async function setObservationVerificationAction(id: string, status: string): Promise<ActionResult> {
  return admin(async (tx) => {
    const s = z.enum(["UNVERIFIED", "VERIFIED", "REJECTED"]).parse(status);
    await tx`update pricing_observations set verification_status = ${s} where id = ${uuid.parse(id)}`;
    return undefined;
  }, "/admin");
}

// ---------------------------------------------------------------- Sources (provenance)

export async function saveSourceAction(id: string | null, form: FormData): Promise<ActionResult> {
  return admin(async (tx, user) => {
    const d = z
      .object({
        name: z.string().trim().min(2).max(200),
        sourceType: z.enum(SOURCE_TYPES),
        sourceUrl: z.string().trim().url("Enter a full URL.").max(500).optional().or(z.literal("")).transform((v) => v || null),
        publisher: opt(200),
        publicationDate: opt(10),
        effectiveDate: opt(10),
        licenseNotes: opt(2000),
        verificationStatus: z.enum(["UNVERIFIED", "VERIFIED", "REJECTED"]),
        notes: opt(2000),
      })
      .parse(fields(form));
    const isDemo = form.get("isDemo") === "on" || d.sourceType === "DEMO";
    if (id) {
      await tx`update pricing_sources set name = ${d.name}, source_type = ${d.sourceType}, source_url = ${d.sourceUrl}, publisher = ${d.publisher}, publication_date = ${d.publicationDate},
        effective_date = ${d.effectiveDate}, license_notes = ${d.licenseNotes}, verification_status = ${d.verificationStatus}, is_demo = ${isDemo}, notes = ${d.notes}
        where id = ${uuid.parse(id)} and company_id is null`;
    } else {
      await tx`insert into pricing_sources (name, source_type, source_url, publisher, publication_date, effective_date, retrieved_at, license_notes, verification_status, is_demo, notes, created_by)
        values (${d.name}, ${d.sourceType}, ${d.sourceUrl}, ${d.publisher}, ${d.publicationDate}, ${d.effectiveDate}, now(), ${d.licenseNotes}, ${d.verificationStatus}, ${isDemo}, ${d.notes}, ${user.id})`;
    }
    return undefined;
  }, "/admin/sources");
}

// ---------------------------------------------------------------- Labor, equipment, productivity, regions

export async function saveLaborRoleAction(form: FormData): Promise<ActionResult> {
  return admin(async (tx) => {
    const d = z.object({ code: z.string().trim().regex(/^[A-Z0-9-]{2,40}$/), name: z.string().trim().min(2).max(120), tradeKey: opt(40) }).parse(fields(form));
    await tx`insert into labor_roles (code, name, trade_key) values (${d.code}, ${d.name}, ${d.tradeKey})`;
    return undefined;
  }, "/admin/labor");
}

/** Appends a new reference labor rate (history is kept; the newest effective rate wins). */
export async function addLaborRateAction(laborRoleId: string, form: FormData): Promise<ActionResult> {
  return admin(async (tx) => {
    const d = z
      .object({
        baseWage: z.coerce.number().min(0).max(1000),
        payrollBurdenPct: z.coerce.number().min(0).max(100),
        workersCompPct: z.coerce.number().min(0).max(100),
        benefitsPerHour: z.coerce.number().min(0).max(500),
        otherBurdenPct: z.coerce.number().min(0).max(100),
        regionId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
        sourceId: uuid,
        effectiveDate: z.string().trim().min(8).max(10),
        notes: opt(500),
      })
      .parse(fields(form));
    const [src] = await tx<{ sourceType: string; isDemo: boolean }[]>`select source_type, is_demo from pricing_sources where id = ${d.sourceId} and company_id is null`;
    if (!src) throw new UserError("Choose a source for this rate.");
    await tx`insert into labor_rates (labor_role_id, region_id, base_wage, payroll_burden_pct, workers_comp_pct, benefits_per_hour, other_burden_pct, source_id, source_type, is_demo, effective_date, notes)
      values (${uuid.parse(laborRoleId)}, ${d.regionId}, ${d.baseWage}, ${d.payrollBurdenPct}, ${d.workersCompPct}, ${d.benefitsPerHour}, ${d.otherBurdenPct}, ${d.sourceId},
        ${src.sourceType}, ${src.isDemo || src.sourceType === "DEMO"}, ${d.effectiveDate}, ${d.notes})`;
    return undefined;
  }, "/admin/labor");
}

export async function saveEquipmentAction(form: FormData): Promise<ActionResult> {
  return admin(async (tx) => {
    const d = z.object({ code: z.string().trim().regex(/^[A-Z0-9-]{2,40}$/), name: z.string().trim().min(2).max(160), category: opt(80), defaultUnit: z.string().trim().min(1).max(12).transform(normalizeUnit) }).parse(fields(form));
    await tx`insert into equipment_items (code, name, category, default_unit, operator_required) values (${d.code}, ${d.name}, ${d.category}, ${d.defaultUnit}, ${form.get("operatorRequired") === "on"})`;
    return undefined;
  }, "/admin/equipment");
}

export async function addEquipmentRateAction(equipmentItemId: string, form: FormData): Promise<ActionResult> {
  return admin(async (tx) => {
    const d = z.object({ rate: z.coerce.number().min(0).max(1_000_000), unit: z.string().trim().min(1).max(12).transform(normalizeUnit), sourceId: uuid, regionId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null) }).parse(fields(form));
    const [src] = await tx<{ sourceType: string; isDemo: boolean }[]>`select source_type, is_demo from pricing_sources where id = ${d.sourceId} and company_id is null`;
    if (!src) throw new UserError("Choose a source for this rate.");
    await tx`insert into equipment_rates (equipment_item_id, rate, unit, source_id, source_type, region_id, is_demo) values (${uuid.parse(equipmentItemId)}, ${d.rate}, ${d.unit}, ${d.sourceId}, ${src.sourceType}, ${d.regionId}, ${src.isDemo || src.sourceType === "DEMO"})`;
    return undefined;
  }, "/admin/equipment");
}

export async function updateProductivityAction(id: string, form: FormData): Promise<ActionResult> {
  return admin(async (tx) => {
    const d = z
      .object({
        laborHoursPerUnit: z.coerce.number().min(0).max(10000),
        crewSize: z.coerce.number().min(0).max(100).optional().or(z.literal("")).transform((v) => (v === "" || v === undefined ? null : v)),
        sourceType: z.enum(SOURCE_TYPES),
        confidence: z.enum(["HIGH", "MEDIUM", "LIMITED", "INSUFFICIENT_DATA"]),
        notes: opt(500),
      })
      .parse(fields(form));
    const isDemo = d.sourceType === "DEMO";
    if (isDemo && d.confidence !== "INSUFFICIENT_DATA") throw new UserError("Demo production rates can't carry a confidence level.");
    await tx`update productivity_rates set labor_hours_per_unit = ${d.laborHoursPerUnit}, production_rate = ${d.laborHoursPerUnit ? 1 / d.laborHoursPerUnit : null}, crew_size = ${d.crewSize},
      source_type = ${d.sourceType}, is_demo = ${isDemo}, confidence = ${d.confidence}, notes = ${d.notes} where id = ${uuid.parse(id)} and company_id is null`;
    return undefined;
  }, "/admin/productivity");
}

export async function saveRegionAction(form: FormData): Promise<ActionResult> {
  return admin(async (tx) => {
    const d = z.object({ code: z.string().trim().regex(/^[A-Z0-9-]{2,20}$/), name: z.string().trim().min(2).max(120), kind: z.enum(["NATIONAL", "STATE", "METRO", "CUSTOM"]), postalPrefixes: z.string().max(2000) }).parse(fields(form));
    const prefixes = d.postalPrefixes.split(/[\s,]+/).map((p) => p.trim()).filter((p) => /^[0-9A-Z]{3}$/i.test(p));
    await tx`insert into regions (code, name, kind, postal_prefixes) values (${d.code}, ${d.name}, ${d.kind}, ${prefixes})
             on conflict (code) do update set name = excluded.name, kind = excluded.kind, postal_prefixes = excluded.postal_prefixes`;
    return undefined;
  }, "/admin/regions");
}

export async function addRegionalFactorAction(form: FormData): Promise<ActionResult> {
  return admin(async (tx) => {
    const d = z
      .object({
        regionId: uuid,
        divisionId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
        materialFactor: z.coerce.number().min(0.2).max(5),
        laborFactor: z.coerce.number().min(0.2).max(5),
        equipmentFactor: z.coerce.number().min(0.2).max(5),
        sourceId: uuid,
        notes: opt(500),
      })
      .parse(fields(form));
    const [src] = await tx<{ isDemo: boolean; sourceType: string }[]>`select is_demo, source_type from pricing_sources where id = ${d.sourceId} and company_id is null`;
    if (!src) throw new UserError("Choose a source.");
    await tx`insert into regional_cost_factors (region_id, division_id, material_factor, labor_factor, equipment_factor, source_id, is_demo, notes)
      values (${d.regionId}, ${d.divisionId}, ${d.materialFactor}, ${d.laborFactor}, ${d.equipmentFactor}, ${d.sourceId}, ${src.isDemo || src.sourceType === "DEMO"}, ${d.notes})`;
    return undefined;
  }, "/admin/regions");
}

// ---------------------------------------------------------------- Missing items

export async function setMissingItemStatusAction(normalizedQuery: string, status: string): Promise<ActionResult> {
  return admin(async (tx) => {
    const s = z.enum(["OPEN", "PLANNED", "ADDED", "DISMISSED"]).parse(status);
    await tx`update catalog_missing_item_requests set status = ${s} where normalized_query = ${z.string().max(200).parse(normalizedQuery)}`;
    return undefined;
  }, "/admin/missing");
}

// ---------------------------------------------------------------- Imports

export interface AnalyzeResult {
  fileName: string;
  format: ParsedTable["format"];
  headers: string[];
  rows: string[][];
  suggested: Record<string, number | null>;
}

/** Step 1: parse the upload and suggest a column mapping. Nothing is written yet. */
export async function analyzeImportAction(form: FormData): Promise<ActionResult<AnalyzeResult>> {
  return run(async () => {
    await requireAdmin();
    const target = z.enum(IMPORT_TARGETS).parse(form.get("target"));
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Choose a CSV, JSON or XLSX file.");
    if (file.size > 15 * 1024 * 1024) throw new UserError("Files must be 15 MB or smaller.");
    const format = detectFormat(file.name);
    if (!format) throw new UserError("Unsupported file type. Use .csv, .json or .xlsx.");
    const buf = Buffer.from(await file.arrayBuffer());
    let table: ParsedTable;
    try {
      if (format === "CSV") table = parseCsv(buf.toString("utf8"));
      else if (format === "JSON") table = parseJson(buf.toString("utf8"));
      else {
        if (buf.subarray(0, 2).toString("latin1") !== "PK") throw new Error("Not a valid .xlsx file.");
        table = sheetToTable((await readXlsx(buf))[0]?.data ?? []);
      }
    } catch (e) {
      throw new UserError(`Couldn't read the file: ${e instanceof Error ? e.message.slice(0, 200) : "unknown error"}`);
    }
    if (table.headers.length === 0 || table.rows.length === 0) throw new UserError("The file has no data rows.");
    return { fileName: file.name.slice(0, 200), format: table.format, headers: table.headers, rows: table.rows, suggested: suggestMapping(table.headers, target) };
  });
}

const ImportInput = z.object({
  target: z.enum(IMPORT_TARGETS),
  fileName: z.string().max(200),
  format: z.enum(["CSV", "JSON", "XLSX"]),
  mapping: z.record(z.string(), z.number().int().min(0).max(500).nullable()),
  rows: z.array(z.array(z.string().max(2000)).max(500)).max(5000),
  sourceId: z.string().uuid().nullable(),
});

export interface PreviewRow extends ValidatedRow {
  match?: { id: string; name: string; score: number; exact: boolean } | null;
}

export interface ImportSummary {
  total: number;
  valid: number;
  review: number;
  errors: number;
  rows: PreviewRow[];
  imported?: number;
  importId?: string;
}

async function matchItem(tx: Tx, v: ValidatedRow["values"]): Promise<PreviewRow["match"]> {
  const code = typeof v.itemCode === "string" ? v.itemCode : null;
  const name = typeof v.name === "string" ? v.name : null;
  if (code) {
    const [hit] = await tx<{ id: string; name: string }[]>`select id, name from cost_items where company_id is null and upper(item_code) = upper(${code})`;
    if (hit) return { ...hit, score: 1, exact: true };
  }
  if (name) {
    const [exact] = await tx<{ id: string; name: string }[]>`
      select i.id, i.name from cost_items i where i.company_id is null and (lower(i.name) = lower(${name})
        or exists (select 1 from cost_item_aliases a where a.cost_item_id = i.id and lower(a.alias) = lower(${name}))) limit 1`;
    if (exact) return { ...exact, score: 1, exact: true };
    const [fuzzy] = await tx<{ id: string; name: string; score: number }[]>`
      select id, name, similarity(name, ${name}) as score from cost_items where company_id is null and similarity(name, ${name}) > 0.3
      order by score desc limit 1`;
    if (fuzzy) return { id: fuzzy.id, name: fuzzy.name, score: Math.round(fuzzy.score * 1000) / 1000, exact: false };
  }
  return null;
}

async function evaluate(tx: Tx, input: z.infer<typeof ImportInput>): Promise<PreviewRow[]> {
  let rows: PreviewRow[] = validateRows(input.target, input.mapping, input.rows);
  if (input.target === "PRICE_OBSERVATIONS") {
    rows = flagPriceOutliers(rows);
    for (const r of rows) {
      if (r.status === "ERROR") continue;
      r.match = await matchItem(tx, r.values);
      if (!r.match) {
        r.status = "REVIEW";
        r.issues = [...r.issues, "No matching catalog item."];
      } else if (!r.match.exact) {
        r.status = "REVIEW";
        r.issues = [...r.issues, `Possible match: ${r.match.name} (${Math.round(r.match.score * 100)}% similar).`];
      }
    }
  }
  if (input.target === "LABOR_RATES") {
    for (const r of rows) {
      if (r.status === "ERROR") continue;
      const [role] = await tx<{ id: string; name: string }[]>`
        select id, name from labor_roles where company_id is null and (upper(code) = upper(${String(r.values.roleCode ?? "")}) or lower(name) = lower(${String(r.values.roleName ?? "")})) limit 1`;
      if (role) r.match = { ...role, score: 1, exact: true };
      else {
        r.status = "REVIEW";
        r.issues = [...r.issues, "Labor role not found."];
      }
    }
  }
  return rows;
}

/** Step 2: validate + preview (dry run). */
export async function previewImportAction(input: z.input<typeof ImportInput>): Promise<ActionResult<ImportSummary>> {
  return admin(async (tx) => {
    const d = ImportInput.parse(input);
    const rows = await evaluate(tx, d);
    return summarize(rows);
  });
}

function summarize(rows: PreviewRow[]): ImportSummary {
  return {
    total: rows.length,
    valid: rows.filter((r) => r.status === "VALID").length,
    review: rows.filter((r) => r.status === "REVIEW").length,
    errors: rows.filter((r) => r.status === "ERROR").length,
    rows,
  };
}

/** Step 3: import valid rows; uncertain rows go to the Review Queue; invalid rows are skipped. */
export async function commitImportAction(input: z.input<typeof ImportInput>): Promise<ActionResult<ImportSummary>> {
  return admin(async (tx, user) => {
    const d = ImportInput.parse(input);
    if (d.target === "PRICE_OBSERVATIONS" && !d.sourceId) throw new UserError("Price imports need a source (provenance) — choose or create one first.");
    const src = d.sourceId
      ? (await tx<{ id: string; sourceType: string; isDemo: boolean }[]>`select id, source_type, is_demo from pricing_sources where id = ${d.sourceId} and company_id is null`)[0]
      : undefined;
    if (d.sourceId && !src) throw new UserError("Source not found.");
    const rows = await evaluate(tx, d);
    const summary = summarize(rows);
    const [imp] = await tx<{ id: string }[]>`
      insert into data_imports (uploaded_by, file_name, format, target, source_id, column_mapping, status, total_rows, valid_rows, review_rows)
      values (${user.id}, ${d.fileName}, ${d.format}, ${d.target}, ${d.sourceId}, ${tx.json(d.mapping)}, 'VALIDATED', ${summary.total}, ${summary.valid}, ${summary.review})
      returning id`;
    let imported = 0;
    for (const r of rows) {
      if (r.status === "ERROR") continue;
      if (r.status === "REVIEW") {
        await tx`insert into catalog_review_queue (item_type, import_id, payload, issues, suggested_match_id, match_score)
          values (${d.target === "PRICE_OBSERVATIONS" && r.match ? "PRODUCT_MATCH" : "IMPORT_ROW"}, ${imp.id},
            ${tx.json({ target: d.target, values: r.values, row: r.index + 2, sourceId: d.sourceId } as never)}, ${r.issues},
            ${d.target === "PRICE_OBSERVATIONS" ? (r.match?.id ?? null) : null}, ${r.match?.score ?? null})`;
        continue;
      }
      await applyRow(tx, d.target, r.values, { importId: imp.id, userId: user.id, source: src, matchId: r.match?.id ?? null });
      imported++;
    }
    await tx`update data_imports set status = 'IMPORTED', imported_rows = ${imported}, completed_at = now() where id = ${imp.id}`;
    return { ...summary, imported, importId: imp.id, rows: rows.filter((r) => r.status !== "VALID").slice(0, 200) };
  }, "/admin");
}

async function applyRow(
  tx: Tx,
  target: ImportTarget,
  v: ValidatedRow["values"],
  ctx: { importId: string | null; userId: string; source?: { id: string; sourceType: string; isDemo: boolean }; matchId: string | null },
) {
  const s = (k: string) => (typeof v[k] === "string" ? (v[k] as string) : null);
  const n = (k: string) => (typeof v[k] === "number" ? (v[k] as number) : null);
  switch (target) {
    case "COST_ITEMS": {
      const trade = s("tradeKey");
      const [div] = trade ? await tx<{ id: string }[]>`select id from catalog_divisions where trade_key = ${trade.toLowerCase()} or lower(name) = lower(${trade}) limit 1` : [];
      const [item] = await tx<{ id: string }[]>`
        insert into cost_items (item_code, name, cost_type, default_unit, division_id, manufacturer, manufacturer_part_number, sku, upc, product_family, created_by)
        values (${s("itemCode")!.toUpperCase()}, ${s("name")}, ${s("costType")}, ${s("unit")}, ${div?.id ?? null}, ${s("manufacturer")}, ${s("manufacturerPartNumber")},
          ${s("sku")}, ${s("upc")}, ${s("productFamily")}, ${ctx.userId})
        on conflict (item_code) where company_id is null do update set name = excluded.name, cost_type = excluded.cost_type, default_unit = excluded.default_unit,
          division_id = coalesce(excluded.division_id, cost_items.division_id), manufacturer = coalesce(excluded.manufacturer, cost_items.manufacturer),
          manufacturer_part_number = coalesce(excluded.manufacturer_part_number, cost_items.manufacturer_part_number), sku = coalesce(excluded.sku, cost_items.sku),
          upc = coalesce(excluded.upc, cost_items.upc), product_family = coalesce(excluded.product_family, cost_items.product_family)
        returning id`;
      for (const alias of (s("aliases") ?? "").split("|").map((a) => a.trim()).filter((a) => a.length >= 2).slice(0, 20)) {
        await tx`insert into cost_item_aliases (cost_item_id, alias, source) values (${item.id}, ${alias}, 'IMPORT') on conflict do nothing`;
      }
      return;
    }
    case "PRICE_OBSERVATIONS": {
      if (!ctx.matchId || !ctx.source) throw new UserError("Missing item match or source.");
      const sourceType = s("sourceType") ?? ctx.source.sourceType;
      const region = s("regionCode")
        ? (await tx<{ id: string }[]>`select id from regions where upper(code) = upper(${s("regionCode")})`)[0]
        : s("postalCode")
          ? (await tx<{ id: string }[]>`select id from regions where ${s("postalCode")!.slice(0, 3)} = any(postal_prefixes) limit 1`)[0]
          : undefined;
      await tx`insert into pricing_observations (cost_item_id, source_id, source_type, price, unit, region_id, postal_code, observed_at, sample_count, is_demo, import_id, metadata, created_by)
        values (${ctx.matchId}, ${ctx.source.id}, ${sourceType}, ${n("price")}, ${s("unit")}, ${region?.id ?? null}, ${s("postalCode")}, ${s("observedAt") ? new Date(s("observedAt")!) : new Date()},
          ${Math.max(1, Math.round(n("sampleCount") ?? 1))}, ${ctx.source.isDemo || sourceType === "DEMO"}, ${ctx.importId}, ${tx.json({ enteredVia: "import" })}, ${ctx.userId})`;
      return;
    }
    case "LABOR_RATES": {
      if (!ctx.matchId) throw new UserError("Missing labor role.");
      const [region] = s("regionCode") ? await tx<{ id: string }[]>`select id from regions where upper(code) = upper(${s("regionCode")})` : [];
      await tx`insert into labor_rates (labor_role_id, region_id, base_wage, payroll_burden_pct, workers_comp_pct, benefits_per_hour, source_id, source_type, is_demo, effective_date)
        values (${ctx.matchId}, ${region?.id ?? null}, ${n("baseWage")}, ${n("payrollBurdenPct") ?? 0}, ${n("workersCompPct") ?? 0}, ${n("benefitsPerHour") ?? 0},
          ${ctx.source?.id ?? null}, ${ctx.source?.sourceType ?? "PUBLIC_DATA"}, ${ctx.source?.isDemo ?? false}, ${s("effectiveDate") ?? new Date().toISOString().slice(0, 10)})`;
      return;
    }
    case "PRODUCTIVITY": {
      const [role] = s("roleCode") ? await tx<{ id: string }[]>`select id from labor_roles where company_id is null and upper(code) = upper(${s("roleCode")})` : [];
      const hrs = n("laborHoursPerUnit");
      const sourceType = ctx.source?.sourceType ?? "INDUSTRY_REFERENCE";
      const isDemo = ctx.source?.isDemo ?? false;
      await tx`insert into productivity_rates (activity_code, activity, trade_key, unit, labor_role_id, crew_size, labor_hours_per_unit, production_rate, source_id, source_type, is_demo, confidence)
        values (${s("activityCode")!.toUpperCase()}, ${s("activity")}, ${s("tradeKey")!.toLowerCase()}, ${s("unit")}, ${role?.id ?? null}, ${n("crewSize")}, ${hrs}, ${hrs ? 1 / hrs : null},
          ${ctx.source?.id ?? null}, ${sourceType}, ${isDemo}, ${isDemo ? "INSUFFICIENT_DATA" : "LIMITED"})
        on conflict (activity_code) where company_id is null do update set activity = excluded.activity, unit = excluded.unit, labor_hours_per_unit = excluded.labor_hours_per_unit,
          production_rate = excluded.production_rate, crew_size = excluded.crew_size, source_id = excluded.source_id, source_type = excluded.source_type, is_demo = excluded.is_demo, updated_at = now()`;
      return;
    }
  }
}

// ---------------------------------------------------------------- Review queue

export async function resolveReviewItemAction(id: string, decision: "APPROVE" | "REJECT" | "MERGE", opts: { matchId?: string | null; notes?: string } = {}): Promise<ActionResult> {
  return admin(async (tx, user) => {
    const dec = z.enum(["APPROVE", "REJECT", "MERGE"]).parse(decision);
    const [item] = await tx<{ id: string; itemType: string; status: string; payload: { target?: ImportTarget; values?: ValidatedRow["values"]; sourceId?: string | null; assemblyId?: string }; suggestedMatchId: string | null; importId: string | null }[]>`
      select id, item_type, status, payload, suggested_match_id, import_id from catalog_review_queue where id = ${uuid.parse(id)} for update`;
    if (!item) throw new UserError("Review item not found.");
    if (item.status !== "PENDING") throw new UserError("This item was already resolved.");
    const notes = z.string().max(1000).optional().parse(opts.notes) ?? null;
    if (dec !== "REJECT") {
      if (item.itemType === "ASSEMBLY" && item.payload.assemblyId) {
        await tx`update assemblies set status = 'VERIFIED' where id = ${item.payload.assemblyId} and company_id is null and status in ('DRAFT', 'IN_REVIEW')`;
      } else if (item.payload.target && item.payload.values) {
        const target = item.payload.target;
        const matchId = opts.matchId ? uuid.parse(opts.matchId) : item.suggestedMatchId;
        const src = item.payload.sourceId
          ? (await tx<{ id: string; sourceType: string; isDemo: boolean }[]>`select id, source_type, is_demo from pricing_sources where id = ${item.payload.sourceId}`)[0]
          : undefined;
        if (target === "PRICE_OBSERVATIONS" && !matchId) throw new UserError("Choose the catalog item this price belongs to.");
        // Re-validate the stored row before writing; reviewers can accept warnings but not errors.
        if (target === "PRICE_OBSERVATIONS" && typeof item.payload.values.price !== "number") throw new UserError("This row has no valid price.");
        let laborRoleId = matchId;
        if (target === "LABOR_RATES" && !laborRoleId) throw new UserError("Create the labor role first, then approve with it selected.");
        if (dec === "MERGE" && target === "PRICE_OBSERVATIONS" && typeof item.payload.values.name === "string") {
          await tx`insert into cost_item_aliases (cost_item_id, alias, source) values (${matchId}, ${item.payload.values.name}, 'REVIEW_MERGE') on conflict do nothing`;
        }
        if (target === "LABOR_RATES") laborRoleId = matchId;
        await applyRow(tx, target, item.payload.values, { importId: item.importId, userId: user.id, source: src, matchId: laborRoleId });
        if (item.importId) await tx`update data_imports set imported_rows = imported_rows + 1 where id = ${item.importId}`;
      }
    } else if (item.itemType === "ASSEMBLY" && item.payload.assemblyId) {
      await tx`update assemblies set status = 'DRAFT' where id = ${item.payload.assemblyId} and company_id is null and status = 'IN_REVIEW'`;
    }
    await tx`update catalog_review_queue set status = ${dec === "APPROVE" ? "APPROVED" : dec === "MERGE" ? "MERGED" : "REJECTED"}, resolution_notes = ${notes},
      reviewed_by = ${user.id}, reviewed_at = now() where id = ${item.id}`;
    return undefined;
  }, "/admin/review");
}

// ---------------------------------------------------------------- BLS wages

/** Imports an official BLS OEWS file (.zip, .xlsx or .csv) as reference labor rates. */
export async function importBlsWagesAction(form: FormData): Promise<ActionResult<{ summary: string }>> {
  return run(async () => {
    const user = await requireAdmin();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Choose the BLS OEWS file (.zip, .xlsx or .csv).");
    if (file.size > 30 * 1024 * 1024) throw new UserError("That file is over 30 MB. Use the state or metro file, or the CLI (`npm run data:bls`).");
    const yearRaw = String(form.get("year") ?? "").trim();
    const year = yearRaw ? z.coerce.number().int().min(2000).max(2100).parse(yearRaw) : null;
    const { readOewsFile, importOewsWages } = await import("@/lib/bls/import");
    let parsed;
    try {
      parsed = await readOewsFile(Buffer.from(await file.arrayBuffer()), file.name);
    } catch (e) {
      throw new UserError(e instanceof Error ? e.message.slice(0, 300) : "Couldn't read the file.");
    }
    const s = await withTenant(user.id, (tx) =>
      importOewsWages(tx, parsed, { userId: user.id, fileName: file.name, year, format: file.name.toLowerCase().endsWith(".csv") ? "CSV" : "XLSX" }).catch((e) => {
        if (e instanceof Error && /survey year|No construction occupations/.test(e.message)) throw new UserError(e.message);
        throw e;
      }),
    );
    revalidatePath("/admin", "layout");
    const parts = Object.entries(s.byAreaType).map(([k, v]) => `${v} ${k.toLowerCase()}`);
    return { summary: `May ${s.year}: ${s.inserted} rates imported${parts.length ? ` (${parts.join(", ")})` : ""}, ${s.alreadyPresent} already present, ${s.regionsCreated} new regions.` };
  });
}

// ---------------------------------------------------------------- Contributor network

const NETWORK_SOURCE = "Industry Estimating contributor network";

/** Publishes an anonymized network median as an Industry reference observation. Recomputed server-side. */
export async function publishContributionAction(costItemId: string, regionId: string | null, unit: string): Promise<ActionResult> {
  return run(async () => {
    const user = await requireAdmin();
    uuid.parse(costItemId);
    if (regionId) uuid.parse(regionId);
    const u = z.string().min(1).max(12).parse(unit);
    const { withService } = await import("@/lib/db");
    const { contributionAggregates, MIN_COMPANIES, WINDOW_MONTHS } = await import("@/lib/data/contributions");
    await withService(async (tx) => {
      const [agg] = await contributionAggregates(tx, { costItemId, regionId, unit: u });
      if (!agg || agg.companies < MIN_COMPANIES) throw new UserError(`Needs prices from at least ${MIN_COMPANIES} companies.`);
      const [recent] = await tx`select 1 from contribution_publications where cost_item_id = ${costItemId} and region_id is not distinct from ${regionId}::uuid and unit = ${u} and created_at > now() - interval '30 days'`;
      if (recent) throw new UserError("Already published in the last 30 days.");
      let [src] = await tx<{ id: string }[]>`select id from pricing_sources where company_id is null and name = ${NETWORK_SOURCE}`;
      if (!src) {
        [src] = await tx<{ id: string }[]>`
          insert into pricing_sources (name, source_type, publisher, retrieved_at, license_notes, verification_status, is_demo, notes, created_by)
          values (${NETWORK_SOURCE}, 'INVOICE', 'Industry Estimating', now(), 'Proprietary. Anonymized aggregate of opted-in contractor invoices.', 'VERIFIED', false,
            ${`Median of per-company medians from at least ${MIN_COMPANIES} companies over ${WINDOW_MONTHS} months. No company identities are stored with published prices.`}, ${user.id})
          returning id`;
      }
      const windowStart = new Date(Date.now() - WINDOW_MONTHS * 30.44 * 86_400_000).toISOString().slice(0, 10);
      const windowEnd = new Date().toISOString().slice(0, 10);
      const [obs] = await tx<{ id: string }[]>`
        insert into pricing_observations (cost_item_id, source_id, source_type, price, unit, region_id, observed_at, verification_status, sample_count, metadata, created_by)
        values (${costItemId}, ${src.id}, 'INVOICE', ${agg.median}, ${u}, ${regionId}, now(), 'VERIFIED', ${agg.observations},
          ${tx.json({ basis: "contributor_network", companies: agg.companies, p25: agg.p25, p75: agg.p75, windowStart, windowEnd })}, ${user.id})
        returning id`;
      await tx`insert into contribution_publications (cost_item_id, region_id, observation_id, unit, companies, observations, median, p25, p75, window_start, window_end, published_by)
        values (${costItemId}, ${regionId}, ${obs.id}, ${u}, ${agg.companies}, ${agg.observations}, ${agg.median}, ${agg.p25}, ${agg.p75}, ${windowStart}, ${windowEnd}, ${user.id})`;
    });
    revalidatePath("/admin/contributions");
    return undefined;
  });
}
