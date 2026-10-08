/**
 * Seeds the Industry Cost Catalog (structural assemblies + clearly labeled DEMO pricing)
 * and a demo company with realistic projects, estimates, proposals and actuals.
 *
 *   npm run db:seed              (development: catalog + demo company with public demo logins)
 *   npm run db:seed:production   (catalog only + one Industry admin from ADMIN_EMAIL / ADMIN_PASSWORD;
 *                                 never creates demo accounts)
 *
 * Runs with `--conditions=react-server` so server-only modules can be imported.
 */
import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });
loadEnv();

import { createSql, type Tx } from "@/lib/db";
import { STANDARD_UNITS } from "@/lib/engine/units";
import { TRADES, tradeLabel } from "@/lib/trades";
import { hashPassword } from "@/lib/auth/password";
import { assemblies, items } from "@/seed/dsl";
import "@/seed/catalog-1";
import "@/seed/catalog-2";
import "@/seed/catalog-3";
import { LABOR_ROLES, DEMO_BURDEN } from "@/seed/labor";
import { TEMPLATES, REVIEW_RULES } from "@/seed/templates";
import { REGIONS } from "@/seed/regions";
import {
  addAssemblyToEstimate,
  createEstimateRecord,
  findAssemblyByCode,
  pricingContextFor,
  recalculateEstimate,
} from "@/lib/data/estimates";
import { createProposalFromEstimate } from "@/lib/data/proposals";

const DEMO_SOURCE_NAME = "Industry Estimating demo dataset (fictional — not for bidding)";
const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

async function seedCatalog(tx: Tx) {
  console.log(`Catalog: ${items.length} cost items, ${assemblies.length} assemblies, ${LABOR_ROLES.length} labor roles`);

  for (const u of STANDARD_UNITS) {
    await tx`insert into units (code, label, dimension, to_base, system) values (${u.code}, ${u.label}, ${u.dimension}, ${u.toBase ?? null}, ${u.system})
             on conflict (code) where company_id is null do update set label = excluded.label`;
  }

  const regionIds = new Map<string, string>();
  for (const r of REGIONS) {
    const [row] = await tx<{ id: string }[]>`
      insert into regions (code, name, kind, postal_prefixes) values (${r.code}, ${r.name}, ${r.kind}, ${r.prefixes})
      on conflict (code) do update set name = excluded.name, postal_prefixes = excluded.postal_prefixes returning id`;
    regionIds.set(r.code, row.id);
  }

  const divisionIds = new Map<string, string>();
  for (const t of TRADES) {
    const [row] = await tx<{ id: string }[]>`
      insert into catalog_divisions (code, name, trade_key, display_order) values (${t.divisionCode}, ${t.label}, ${t.key}, ${t.order})
      on conflict (code) do update set name = excluded.name, trade_key = excluded.trade_key returning id`;
    divisionIds.set(t.key, row.id);
  }

  const categoryIds = new Map<string, string>();
  const categories = new Set(assemblies.map((a) => `${a.trade}::${a.category}`));
  let catOrder = 0;
  for (const key of categories) {
    const [trade, name] = key.split("::");
    const code = `${trade}-${slug(name)}`;
    const [row] = await tx<{ id: string }[]>`
      insert into catalog_categories (division_id, code, name, display_order) values (${divisionIds.get(trade)!}, ${code}, ${name}, ${catOrder++})
      on conflict (code) do update set name = excluded.name returning id`;
    categoryIds.set(key, row.id);
  }

  const [demoSource] = await tx<{ id: string }[]>`
    insert into pricing_sources (name, source_type, is_demo, verification_status, license_notes, notes)
    select ${DEMO_SOURCE_NAME}, 'DEMO', true, 'UNVERIFIED',
      'Fictional values created for product demonstration. Not market data. Do not use for bidding.',
      'Replace with company costs, supplier quotes or verified observations.'
    where not exists (select 1 from pricing_sources where name = ${DEMO_SOURCE_NAME})
    returning id`;
  const demoSourceId = demoSource?.id ?? (await tx<{ id: string }[]>`select id from pricing_sources where name = ${DEMO_SOURCE_NAME}`)[0].id;
  const unitDefName = "Unit definition ($1.00 per unit)";
  const [unitSrc] = await tx<{ id: string }[]>`
    insert into pricing_sources (name, source_type, is_demo, verification_status, notes)
    select ${unitDefName}, 'INDUSTRY_REFERENCE', false, 'VERIFIED', 'Allowance items entered directly in dollars.'
    where not exists (select 1 from pricing_sources where name = ${unitDefName}) returning id`;
  const unitSourceId = unitSrc?.id ?? (await tx<{ id: string }[]>`select id from pricing_sources where name = ${unitDefName}`)[0].id;

  const itemIds = new Map<string, string>();
  for (const it of items) {
    const [row] = await tx<{ id: string; inserted: boolean }[]>`
      insert into cost_items (item_code, name, description, division_id, cost_type, default_unit, manufacturer, product_family,
        package_quantity, package_unit, coverage_quantity, coverage_unit, dimensions)
      values (${it.code}, ${it.name}, ${it.description ?? null}, ${divisionIds.get(it.trade) ?? null}, ${it.costType}, ${it.unit},
        ${it.manufacturer ?? null}, ${it.productFamily ?? null}, ${it.packageQuantity ?? null}, ${it.packageUnit ?? null},
        ${it.coverageQuantity ?? null}, ${it.coverageUnit ?? null}, ${it.dimensions ?? null})
      on conflict (item_code) where company_id is null do update set name = excluded.name, description = excluded.description
      returning id, (xmax = 0) as inserted`;
    itemIds.set(it.code, row.id);
    for (const alias of it.aliases ?? []) {
      await tx`insert into cost_item_aliases (cost_item_id, alias, source) values (${row.id}, ${alias}, 'seed') on conflict do nothing`;
    }
    if (row.inserted && it.demoPrice !== null) {
      if (it.code === "AL-CONTINGENCY") {
        await tx`insert into pricing_observations (cost_item_id, source_id, source_type, price, unit, observed_at, verification_status, is_demo)
                 values (${row.id}, ${unitSourceId}, 'INDUSTRY_REFERENCE', 1, 'LS', now(), 'VERIFIED', false)`;
      } else {
        await tx`insert into pricing_observations (cost_item_id, source_id, source_type, price, unit, observed_at, verification_status, is_demo, region_id, metadata)
                 values (${row.id}, ${demoSourceId}, 'DEMO', ${it.demoPrice}, ${it.unit}, ${daysAgo(30)}, 'UNVERIFIED', true, ${regionIds.get("US")!},
                         ${tx.json({ label: "DEMO DATA" })})`;
      }
    }
  }

  const roleIds = new Map<string, string>();
  for (const r of LABOR_ROLES) {
    const [row] = await tx<{ id: string; inserted: boolean }[]>`
      insert into labor_roles (code, name, trade_key) values (${r.code}, ${r.name}, ${r.trade})
      on conflict (code) where company_id is null do update set name = excluded.name returning id, (xmax = 0) as inserted`;
    roleIds.set(r.code, row.id);
    if (row.inserted) {
      await tx`insert into labor_rates (labor_role_id, region_id, base_wage, payroll_burden_pct, workers_comp_pct, benefits_per_hour, other_burden_pct,
                 source_id, source_type, is_demo, notes)
               values (${row.id}, ${regionIds.get("US")!}, ${r.demoWage}, ${DEMO_BURDEN.payrollBurdenPct}, ${DEMO_BURDEN.workersCompPct},
                 ${DEMO_BURDEN.benefitsPerHour}, ${DEMO_BURDEN.otherBurdenPct}, ${demoSourceId}, 'DEMO', true,
                 'DEMO DATA — fictional wage and burden. Not public wage statistics and not your labor cost.')`;
    }
  }

  // Equipment items mirror equipment cost items.
  for (const it of items.filter((i) => i.costType === "EQUIPMENT")) {
    await tx`insert into equipment_items (code, name, default_unit, cost_item_id) values (${it.code}, ${it.name}, ${it.unit}, ${itemIds.get(it.code)!})
             on conflict (code) where company_id is null do nothing`;
  }

  // Assemblies (two passes so nested references resolve regardless of order).
  const lineageByCode = new Map<string, string>();
  const created: { code: string; assemblyId: string }[] = [];
  for (const a of assemblies) {
    const [existing] = await tx<{ id: string; lineageId: string }[]>`select id, lineage_id from assemblies where code = ${a.code} and company_id is null and is_current`;
    if (existing) {
      lineageByCode.set(a.code, existing.lineageId);
      continue;
    }
    const [row] = await tx<{ id: string; lineageId: string }[]>`
      insert into assemblies (code, name, description, division_id, category_id, trade_key, estimate_unit, primary_input, inputs, derived, tags, status, published_at)
      values (${a.code}, ${a.name}, ${a.description}, ${divisionIds.get(a.trade) ?? null}, ${categoryIds.get(`${a.trade}::${a.category}`) ?? null},
        ${a.trade}, ${a.unit}, ${a.primary}, ${tx.json(a.inputs as unknown as Parameters<typeof tx.json>[0])},
        ${tx.json((a.derived ?? []) as unknown as Parameters<typeof tx.json>[0])}, ${a.tags ?? []}, 'PUBLISHED', now())
      returning id, lineage_id`;
    lineageByCode.set(a.code, row.lineageId);
    created.push({ code: a.code, assemblyId: row.id });
  }
  for (const { code, assemblyId } of created) {
    const a = assemblies.find((x) => x.code === code)!;
    let order = 0;
    for (const c of a.components) {
      let productivityId: string | null = null;
      if (c.type === "LABOR" && c.unit !== "HR") {
        const [p] = await tx<{ id: string }[]>`
          insert into productivity_rates (activity_code, activity, trade_key, unit, labor_role_id, labor_hours_per_unit, production_rate,
            source_id, source_type, is_demo, confidence, notes)
          values (${`${a.code}.${c.key}`}, ${`${c.name} — ${a.name}`}, ${a.trade}, ${c.unit}, ${roleIds.get(c.role!) ?? null},
            ${c.hours ?? null}, ${c.hours ? 1 / c.hours : null}, ${demoSourceId}, 'DEMO', ${c.hours !== null && c.hours !== undefined},
            ${c.hours ? "LIMITED" : "INSUFFICIENT_DATA"},
            ${c.hours ? "DEMO DATA — illustrative productivity assumption. Confirm with your crew's production." : "Productivity unknown — enter your crew's hours per unit."})
          on conflict (activity_code) where company_id is null do update set activity = excluded.activity
          returning id`;
        productivityId = p.id;
      }
      if (c.item && !itemIds.has(c.item)) throw new Error(`Assembly ${a.code} references unknown item ${c.item}`);
      if (c.role && !roleIds.has(c.role)) throw new Error(`Assembly ${a.code} references unknown role ${c.role}`);
      if (c.sub && !lineageByCode.has(c.sub)) throw new Error(`Assembly ${a.code} references unknown sub-assembly ${c.sub}`);
      await tx`
        insert into assembly_components (assembly_id, component_key, display_order, name, cost_type, cost_item_id, labor_role_id, productivity_rate_id,
          sub_assembly_lineage_id, sub_assembly_inputs, quantity_formula, unit, waste_percent, apply_waste_to_labor, round_up, is_optional, default_enabled, notes)
        values (${assemblyId}, ${c.key}, ${order++}, ${c.name}, ${c.type}, ${c.item ? itemIds.get(c.item)! : null}, ${c.role ? roleIds.get(c.role)! : null},
          ${productivityId}, ${c.sub ? lineageByCode.get(c.sub)! : null}, ${c.subInputs ? tx.json(c.subInputs) : null}, ${c.formula}, ${c.unit},
          ${c.waste ?? 0}, ${c.wasteToLabor ?? false}, ${c.roundUp ?? false}, ${c.optional ?? false}, ${c.enabled ?? !c.optional}, ${c.notes ?? null})`;
    }
    let mOrder = 0;
    for (const m of a.modifiers ?? []) {
      const [mod] = await tx<{ id: string }[]>`
        insert into assembly_modifiers (assembly_id, modifier_key, label, description, display_order)
        values (${assemblyId}, ${m.key}, ${m.label}, ${m.description ?? null}, ${mOrder++}) returning id`;
      let oOrder = 0;
      for (const o of m.options) {
        await tx`insert into modifier_options (modifier_id, option_key, label, is_default, effects, display_order)
                 values (${mod.id}, ${o.key}, ${o.label}, ${o.isDefault ?? false}, ${tx.json(o.effects as unknown as Parameters<typeof tx.json>[0])}, ${oOrder++})`;
      }
    }
  }

  // Templates
  for (const [i, t] of TEMPLATES.entries()) {
    const [exists] = await tx`select 1 from templates where company_id is null and name = ${t.name}`;
    if (exists) continue;
    const [tpl] = await tx<{ id: string }[]>`
      insert into templates (name, description, trade_key, project_type, sample_description, display_order)
      values (${t.name}, ${t.description}, ${t.trade}, ${t.projectType}, ${t.sampleDescription}, ${i}) returning id`;
    for (const [si, s] of t.sections.entries()) {
      const [sec] = await tx<{ id: string }[]>`
        insert into template_sections (template_id, name, trade_key, display_order) values (${tpl.id}, ${s.name}, ${s.trade}, ${si}) returning id`;
      for (const [ii, it] of s.items.entries()) {
        if (!lineageByCode.has(it.code)) throw new Error(`Template ${t.name} references unknown assembly ${it.code}`);
        await tx`insert into template_items (template_section_id, assembly_code, default_inputs, modifier_selections, display_order)
                 values (${sec.id}, ${it.code}, ${tx.json(it.inputs ?? {})}, ${tx.json(it.modifiers ?? {})}, ${ii})`;
      }
    }
  }

  const [{ n: ruleCount }] = await tx<{ n: number }[]>`select count(*)::int as n from scope_review_rules where company_id is null`;
  if (ruleCount === 0) {
    for (const r of REVIEW_RULES) {
      if (!lineageByCode.has(r.suggest)) throw new Error(`Review rule references unknown assembly ${r.suggest}`);
      await tx`insert into scope_review_rules (trigger_assembly_codes, trigger_trades, suggest_assembly_code, suggest_label, reason)
               values (${r.triggers}, ${r.trades ?? []}, ${r.suggest}, ${r.label}, ${r.reason})`;
    }
  }
  return { regionIds, itemIds, roleIds };
}

async function ensureUser(tx: Tx, email: string, fullName: string, password: string): Promise<string> {
  const [existing] = await tx<{ id: string }[]>`select id from users where lower(email) = lower(${email})`;
  if (existing) return existing.id;
  let id: string | undefined;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { createClient } = await import("@supabase/supabase-js");
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
    if (error) throw error;
    id = data.user.id;
  }
  const [row] = await tx<{ id: string }[]>`
    insert into users (id, email, full_name) values (coalesce(${id ?? null}::uuid, gen_random_uuid()), ${email}, ${fullName}) returning id`;
  await tx`insert into local_credentials (user_id, password_hash) values (${row.id}, ${await hashPassword(password)})`;
  return row.id;
}

async function seedDemo(tx: Tx, refs: { regionIds: Map<string, string>; itemIds: Map<string, string>; roleIds: Map<string, string> }) {
  const adminId = await ensureUser(tx, "admin@industryestimating.com", "Industry Admin", "industry-admin-2026");
  await tx`insert into platform_admins (user_id) values (${adminId}) on conflict do nothing`;
  const userId = await ensureUser(tx, "demo@industryestimating.com", "Jordan Reyes", "demo-password-2026");
  const estimatorId = await ensureUser(tx, "estimator@industryestimating.com", "Sam Patel", "demo-password-2026");

  // Recreate the demo company from scratch each run.
  await tx`delete from companies where name = 'Summit Ridge Builders (Demo)'`;
  const [company] = await tx<{ id: string }[]>`
    insert into companies (name, phone, email, website, address_line1, city, state, postal_code, license_number, accent_color,
      proposal_footer, service_radius_miles, region_id, trades, onboarding_completed_at)
    values ('Summit Ridge Builders (Demo)', '(813) 555-0148', 'office@summitridge.example', 'summitridge.example', '2400 N Tampa St',
      'Tampa', 'FL', '33602', 'CGC1530000 (demo)', '#F5B700', 'Licensed & insured general contractor. Demo company for Industry Estimating.',
      45, ${refs.regionIds.get("US-FL")!}, ${["general", "roofing", "fencing", "concrete", "flooring", "tile", "plumbing", "electrical", "painting", "drywall"]}, now())
    returning id`;
  const cid = company.id;
  await tx`insert into company_members (company_id, user_id, role) values (${cid}, ${userId}, 'OWNER'), (${cid}, ${estimatorId}, 'ESTIMATOR')`;
  await tx`insert into company_settings (company_id, overhead_percent, pricing_method, markup_percent, margin_percent, tax_percent, tax_basis)
           values (${cid}, 12, 'MARGIN', 20, 25, 7, 'MATERIALS')`;
  await tx`insert into subscriptions (company_id, plan, status, provider, billing_interval, current_period_end)
           values (${cid}, 'PRO', 'ACTIVE', 'DEVELOPMENT', 'MONTHLY', ${new Date(Date.now() + 30 * DAY)})`;

  // Company labor rates (company's own burdened cost).
  const laborRates: [string, number][] = [["ROOFER", 26], ["CARPENTER", 31], ["FENCE-INSTALLER", 23], ["GEN-LABORER", 20], ["CONCRETE-FINISHER", 27], ["FLOOR-INSTALLER", 26]];
  for (const [code, wage] of laborRates) {
    await tx`insert into company_labor_rates (company_id, labor_role_id, base_wage, payroll_burden_pct, workers_comp_pct, benefits_per_hour, other_burden_pct, updated_by)
             values (${cid}, ${refs.roleIds.get(code)!}, ${wage}, 9.5, 11, 2.5, 3, ${userId})`;
  }

  // Company cost catalog: saved costs (some stale to drive the legitimate cost alert).
  const saved: [string, number, string, number, string | null][] = [
    ["MT-OSB-716", 14.37, "SHEET", 12, "ABC Supply (demo)"],
    ["MT-SHINGLE-ARCH", 36.5, "BUNDLE", 20, "ABC Supply (demo)"],
    ["MT-UNDERLAY-SYNTH", 109, "ROLL", 20, "ABC Supply (demo)"],
    ["MT-DRIP-EDGE", 9.25, "EA", 200, "ABC Supply (demo)"],
    ["MT-VINYL-PANEL-6X8", 89, "EA", 35, "Fence Depot (demo)"],
    ["MT-VINYL-POST-5", 36, "EA", 35, "Fence Depot (demo)"],
    ["MT-POST-CONCRETE-50", 6.25, "BAG", 190, null],
    ["MT-READYMIX-3000", 162, "CY", 210, "Coastal Ready Mix (demo)"],
    ["MT-READYMIX-4000", 176, "CY", 210, "Coastal Ready Mix (demo)"],
    ["MT-LVP-20MIL", 2.49, "SF", 240, "Floor Source (demo)"],
    ["MT-TILE-PORCELAIN", 2.95, "SF", 250, null],
    ["MT-THINSET", 23, "BAG", 260, null],
    ["MT-GROUT", 21, "BAG", 270, null],
    ["MT-PAINT-INT", 39, "GAL", 280, null],
    ["MT-PAINT-CEILING", 29, "GAL", 290, null],
    ["MT-DRYWALL-12-4X8", 12.9, "SHEET", 300, null],
    ["MT-TOILET", 265, "EA", 320, null],
    ["MT-RECESSED-6", 21, "EA", 330, null],
    ["MT-GRAVEL-57", 39, "TON", 340, null],
    ["MT-WWM", 0.26, "SF", 350, null],
  ];
  for (const [code, cost, unit, age, vendor] of saved) {
    const itemId = refs.itemIds.get(code)!;
    await tx`insert into company_cost_items (company_id, cost_item_id, unit_cost, unit, vendor, updated_by, created_at, updated_at)
             values (${cid}, ${itemId}, ${cost}, ${unit}, ${vendor}, ${userId}, ${daysAgo(age)}, ${daysAgo(age)})`;
    await tx`insert into pricing_observations (cost_item_id, company_id, source_type, price, unit, observed_at, verification_status, created_by, metadata)
             values (${itemId}, ${cid}, 'COMPANY_ENTERED', ${cost}, ${unit}, ${daysAgo(age)}, 'VERIFIED', ${userId}, ${tx.json({ vendor })})`;
  }
  // Company supplier, invoice and history observations for 7/16 OSB (price history chart & cost details).
  const osb = refs.itemIds.get("MT-OSB-716")!;
  const [supplierSrc] = await tx<{ id: string }[]>`
    insert into pricing_sources (company_id, name, source_type, verification_status, notes) values (${cid}, 'ABC Supply — Tampa branch (demo)', 'SUPPLIER', 'VERIFIED', 'Demo company supplier account') returning id`;
  const osbHistory: [number, number, string][] = [[300, 16.9, "INVOICE"], [240, 15.95, "INVOICE"], [180, 15.4, "SUPPLIER"], [120, 14.92, "SUPPLIER"], [60, 14.88, "SUPPLIER"], [21, 14.18, "INVOICE"]];
  for (const [age, price, type] of osbHistory) {
    await tx`insert into pricing_observations (cost_item_id, company_id, source_id, source_type, price, unit, observed_at, verification_status, postal_code, region_id, created_by)
             values (${osb}, ${cid}, ${supplierSrc.id}, ${type}, ${price}, 'SHEET', ${daysAgo(age)}, 'VERIFIED', '33602', ${refs.regionIds.get("US-FL")!}, ${userId})`;
  }
  const [retail] = await tx<{ id: string }[]>`
    insert into pricing_sources (name, source_type, is_demo, verification_status, license_notes)
    values ('Retail shelf price (demo observation)', 'RETAIL_REFERENCE', true, 'UNVERIFIED', 'Fictional observation for demonstration') returning id`;
  await tx`insert into pricing_observations (cost_item_id, source_id, source_type, price, unit, observed_at, postal_code, is_demo, region_id)
           values (${osb}, ${retail.id}, 'RETAIL_REFERENCE', 16.48, 'SHEET', ${daysAgo(9)}, '33607', true, ${refs.regionIds.get("US-FL")!}),
                  (${osb}, ${retail.id}, 'RETAIL_REFERENCE', 17.98, 'SHEET', ${daysAgo(70)}, '33607', true, ${refs.regionIds.get("US-FL")!})`;

  // Company productivity override.
  const [prod] = await tx<{ id: string }[]>`select id from productivity_rates where activity_code = 'RF-ARCH-REPL.install'`;
  await tx`insert into company_productivity_rates (company_id, productivity_rate_id, labor_hours_per_unit, notes, updated_by)
           values (${cid}, ${prod.id}, 1.45, 'Our 4-person crew averages ~1.45 crew-hours per square on walkable roofs.', ${userId})`;

  // Clients
  const clients: { first: string; last: string; email: string; phone: string; address: string }[] = [
    { first: "Mark", last: "Johnson", email: "mark.johnson@example.com", phone: "(813) 555-0101", address: "4120 W San Nicholas St, Tampa, FL 33629" },
    { first: "Elena", last: "Martinez", email: "elena.martinez@example.com", phone: "(813) 555-0102", address: "918 E Hamilton Ave, Tampa, FL 33604" },
    { first: "David", last: "Chen", email: "dchen@example.com", phone: "(727) 555-0103", address: "2207 Bayshore Blvd, Tampa, FL 33606" },
    { first: "Priya", last: "Patel", email: "priya.patel@example.com", phone: "(813) 555-0104", address: "6511 N Florida Ave, Tampa, FL 33604" },
    { first: "Chidi", last: "Okafor", email: "chidi.okafor@example.com", phone: "(813) 555-0105", address: "1503 W Swann Ave, Tampa, FL 33606" },
    { first: "Laura", last: "Bennett", email: "laura.bennett@example.com", phone: "(813) 555-0106", address: "3302 W Bay to Bay Blvd, Tampa, FL 33629" },
  ];
  const clientIds: string[] = [];
  for (const [i, c] of clients.entries()) {
    const [row] = await tx<{ id: string }[]>`
      insert into clients (company_id, first_name, last_name, email, phone, project_address, billing_address, created_by, created_at)
      values (${cid}, ${c.first}, ${c.last}, ${c.email}, ${c.phone}, ${c.address}, ${c.address}, ${userId}, ${daysAgo(90 - i * 12)}) returning id`;
    clientIds.push(row.id);
  }

  const settings = { allowDemoPricing: true, priceTierOrder: null, supplierMaxAgeDays: 180, actualMaxAgeDays: 365 };
  const companyGeo = { postalCode: "33602", regionId: refs.regionIds.get("US-FL")! };

  async function project(args: {
    client: number;
    name: string;
    type: string;
    status: string;
    description: string;
    age: number;
    scopes: { code: string; inputs: Record<string, number | null>; modifiers?: Record<string, string>; reason: string; source?: "KEYWORD_SCOPE" | "TEMPLATE" | "ESTIMATOR" }[];
    estimateStatus: string;
    pricing?: { method: "MARKUP" | "MARGIN"; markup?: number; margin?: number };
  }) {
    const address = clients[args.client].address.split(",");
    const [p] = await tx<{ id: string }[]>`
      insert into projects (company_id, client_id, name, address_line1, city, state, postal_code, project_type, status, description, source, created_by, created_at)
      values (${cid}, ${clientIds[args.client]}, ${args.name}, ${address[0]}, ${address[1].trim()}, 'FL', ${address[2].trim().split(" ")[1]},
        ${args.type}, ${args.status}, ${args.description}, 'DESCRIPTION', ${userId}, ${daysAgo(args.age)}) returning id`;
    const estimateId = await createEstimateRecord(tx, {
      companyId: cid,
      userId,
      projectId: p.id,
      title: args.name,
      description: args.description,
      scopeInterpretation: { provider: "keyword", note: "Seeded demo estimate" },
      pricing: {
        overheadPercent: 12,
        pricingMethod: args.pricing?.method ?? "MARGIN",
        markupPercent: args.pricing?.markup ?? 20,
        marginPercent: args.pricing?.margin ?? 25,
        taxPercent: 7,
        taxBasis: "MATERIALS",
      },
    });
    const ctx = pricingContextFor(cid, settings, companyGeo, p.id);
    for (const s of args.scopes) {
      const a = await findAssemblyByCode(tx, cid, s.code);
      if (!a) throw new Error(`Missing assembly ${s.code}`);
      await addAssemblyToEstimate(tx, {
        estimateId,
        companyId: cid,
        userId,
        assemblyId: a.id,
        inputs: s.inputs,
        modifierSelections: s.modifiers,
        inclusionReason: s.reason,
        source: s.source ?? "KEYWORD_SCOPE",
        pricing: ctx,
      });
    }
    await recalculateEstimate(tx, estimateId);
    await tx`update estimates set status = ${args.estimateStatus}, created_at = ${daysAgo(args.age)}, updated_at = ${daysAgo(Math.max(args.age - 2, 0))} where id = ${estimateId}`;
    await tx`insert into activity_log (company_id, user_id, entity_type, entity_id, action, summary, created_at)
             values (${cid}, ${userId}, 'estimate', ${estimateId}, 'created', ${`Created estimate for ${args.name}`}, ${daysAgo(args.age)})`;
    return { projectId: p.id, estimateId };
  }

  const roof = await project({
    client: 0,
    name: "Johnson Residence — Roof Replacement",
    type: "Roof replacement",
    status: "PROPOSAL_SENT",
    age: 6,
    estimateStatus: "SENT",
    description: "Replace 2,100 sq ft architectural shingle roof. Tear off existing roof, replace approximately six sheets of damaged decking, install synthetic underlayment, architectural shingles, drip edge, permit and dumpster.",
    scopes: [
      { code: "RF-ARCH-REPL", inputs: { roof_area_sf: 2100, eave_lf: 140, ridge_lf: 48, layers: 1, decking_sheets: 6 }, modifiers: { pitch: "moderate", stories: "one", complexity: "moderate" }, reason: 'Matched "architectural shingle roof" and "tear off" in the description' },
      { code: "RF-DRIP", inputs: { length_lf: 220 }, reason: 'Matched "drip edge"' },
      { code: "GC-PERMIT", inputs: { permit_count: 1 }, reason: 'Matched "permit"' },
      { code: "GC-DUMPSTER", inputs: { hauls: 1, tons_per_haul: 4 }, reason: 'Matched "dumpster"' },
    ],
  });
  // Permit fee is a real-world number the contractor entered.
  await tx`update estimate_component_snapshots set overrides = ${tx.json({ unitCost: 285 })}
           where component_key = 'permit' and estimate_assembly_id in (select id from estimate_assemblies where estimate_id = ${roof.estimateId} and assembly_code = 'GC-PERMIT')`;
  await tx`update estimate_component_snapshots set overrides = ${tx.json({ unitCost: 68 })}
           where component_key = 'decking' and estimate_assembly_id in (select id from estimate_assemblies where estimate_id = ${roof.estimateId} and assembly_code = 'RF-ARCH-REPL')`;
  await recalculateEstimate(tx, roof.estimateId);

  const fence = await project({
    client: 1,
    name: "Martinez Backyard — Vinyl Privacy Fence",
    type: "Fence",
    status: "ACCEPTED",
    age: 20,
    estimateStatus: "ACCEPTED",
    pricing: { method: "MARKUP", markup: 30 },
    description: "Build approximately 240 LF of six-foot white vinyl privacy fence with two gates. Remove existing wood fence and haul away.",
    scopes: [
      { code: "FN-REMOVE", inputs: { fence_length_lf: 240 }, reason: 'Matched "remove existing wood fence and haul away"' },
      { code: "FN-VINYL-6", inputs: { fence_length_lf: 240, fence_height_ft: 6, gate_count: 2, gate_width_ft: 4, panel_width_ft: 8, corners: 4 }, reason: 'Matched "vinyl privacy fence" with 240 LF and two gates' },
    ],
  });

  const bath = await project({
    client: 2,
    name: "Chen Hall Bath — Walk-in Shower Remodel",
    type: "Bathroom remodel",
    status: "ESTIMATING",
    age: 3,
    estimateStatus: "DRAFT",
    description: "Remodel an 8x10 bathroom. Remove tub and install walk-in shower, new vanity, toilet, tile floor and shower walls, four recessed lights and repaint.",
    scopes: [
      { code: "DM-BATH", inputs: { floor_area_sf: 80 }, reason: 'Matched "remodel" + "8x10 bathroom" (80 SF)' },
      { code: "DM-TUB", inputs: { count: 1 }, reason: 'Matched "remove tub"' },
      { code: "PL-TUB-TO-SHOWER", inputs: { count: 1 }, reason: 'Matched "walk-in shower"' },
      { code: "PL-TOILET", inputs: { count: 1 }, reason: 'Matched "toilet"' },
      { code: "CB-VANITY", inputs: { count: 1 }, reason: 'Matched "new vanity"' },
      { code: "PL-VANITY", inputs: { count: 1 }, reason: "Vanity requires plumbing hookup" },
      { code: "EL-RECESSED", inputs: { count: 4 }, modifiers: { wiring_access: "attic" }, reason: 'Matched "four recessed lights"' },
      { code: "TL-FLOOR", inputs: { area_sf: 80 }, reason: 'Matched "tile floor" (80 SF from 8x10)' },
      { code: "TL-SHOWER-WALLS", inputs: { shower_wall_sf: null }, reason: 'Matched "shower walls" — shower wall area needed' },
      { code: "TL-SHOWER-FLOOR", inputs: { shower_floor_sf: 15 }, reason: "Walk-in shower floor" },
      { code: "PT-INT-WALLS", inputs: { wall_area_sf: 288, coats: 2 }, reason: 'Matched "repaint" — 36 LF perimeter × 8 ft (confirm)' },
    ],
  });

  const drive = await project({
    client: 3,
    name: "Patel Driveway Replacement",
    type: "Driveway replacement",
    status: "COMPLETED",
    age: 75,
    estimateStatus: "WON",
    description: "Tear out and replace a 640 sq ft concrete driveway with 4 inches of gravel base.",
    scopes: [
      { code: "DM-CONCRETE", inputs: { area_sf: 640, thickness_in: 4 }, reason: 'Matched "tear out" concrete' },
      { code: "SW-GRAVEL-BASE", inputs: { area_sf: 640, depth_in: 4 }, reason: 'Matched "4 inches of gravel base"' },
      { code: "CN-DRIVEWAY", inputs: { area_sf: 640, perimeter_lf: 104, thickness_in: 5 }, reason: 'Matched "concrete driveway"' },
    ],
  });

  const floor = await project({
    client: 4,
    name: "Okafor Condo — LVP Flooring",
    type: "Flooring",
    status: "COMPLETED",
    age: 48,
    estimateStatus: "WON",
    description: "Remove carpet and install 1,200 sq ft of LVP flooring with new baseboard and transitions.",
    scopes: [
      { code: "FL-REMOVE", inputs: { area_sf: 1200 }, modifiers: { type: "carpet" }, reason: 'Matched "remove carpet"' },
      { code: "FL-LVP", inputs: { area_sf: 1200, perimeter_lf: 320, transitions: 4 }, modifiers: { furniture: "light" }, reason: 'Matched "LVP flooring" 1,200 SF' },
      { code: "FL-BASEBOARD", inputs: { length_lf: 320 }, reason: 'Matched "new baseboard"' },
      { code: "FL-TRANSITIONS", inputs: { count: 4 }, reason: 'Matched "transitions"' },
    ],
  });

  const paint = await project({
    client: 5,
    name: "Bennett Living Areas — Interior Repaint",
    type: "Painting",
    status: "LOST",
    age: 34,
    estimateStatus: "LOST",
    pricing: { method: "MARKUP", markup: 35 },
    description: "Repaint 2,400 sq ft of interior walls and ceilings, 400 LF of trim and 8 doors.",
    scopes: [
      { code: "PT-PREP", inputs: { area_sf: 2400 }, reason: "Prep for repaint" },
      { code: "PT-INT-WALLS", inputs: { wall_area_sf: 2400, coats: 2 }, reason: 'Matched "interior walls"' },
      { code: "PT-CEILINGS", inputs: { ceiling_area_sf: 1100, coats: 1 }, reason: 'Matched "ceilings"' },
      { code: "PT-TRIM", inputs: { length_lf: 400, coats: 2 }, reason: 'Matched "400 LF of trim"' },
      { code: "PT-DOORS", inputs: { count: 8 }, reason: 'Matched "8 doors"' },
    ],
  });
  void paint;
  void bath;

  // A lead with no estimate yet.
  await tx`insert into projects (company_id, client_id, name, project_type, status, description, created_by, created_at)
           values (${cid}, ${clientIds[2]}, 'Chen Kitchen — Cabinets & Quartz', 'Kitchen remodel', 'LEAD',
                   'Client asked about a kitchen refresh after the bathroom. Visit scheduled.', ${userId}, ${daysAgo(1)})`;

  // Proposals: roof (sent, good/better/best) and fence (accepted).
  const [roofTotal] = await tx<{ customerPrice: number }[]>`select customer_price from estimates where id = ${roof.estimateId}`;
  const roofProposal = await createProposalFromEstimate(tx, {
    estimateId: roof.estimateId,
    companyId: cid,
    userId,
    options: [
      { tier: "GOOD", name: "Standard architectural shingles", description: "30-year limited warranty architectural shingles.", price: roofTotal.customerPrice },
      { tier: "BETTER", name: "Premium architectural shingles", description: "Upgraded impact-resistant shingle line with enhanced wind warranty.", price: Math.round(roofTotal.customerPrice * 1.12), isRecommended: true },
      { tier: "BEST", name: "Designer shingles", description: "Designer profile shingles with lifetime limited warranty and upgraded ridge.", price: Math.round(roofTotal.customerPrice * 1.31) },
    ],
  });
  await tx`update proposals set status = 'SENT', sent_at = ${daysAgo(5)}, created_at = ${daysAgo(5)} where id = ${roofProposal}`;
  await tx`insert into proposal_events (proposal_id, company_id, event_type, created_at) values (${roofProposal}, ${cid}, 'SENT', ${daysAgo(5)})`;

  const fenceProposal = await createProposalFromEstimate(tx, { estimateId: fence.estimateId, companyId: cid, userId });
  const [fp] = await tx<{ total: number }[]>`select total from proposals where id = ${fenceProposal}`;
  await tx`update proposals set status = 'ACCEPTED', sent_at = ${daysAgo(18)}, viewed_at = ${daysAgo(17)}, accepted_at = ${daysAgo(15)}, created_at = ${daysAgo(18)} where id = ${fenceProposal}`;
  await tx`insert into proposal_acceptances (proposal_id, company_id, decision, signer_name, signer_email, signature_text, total, ip_address, user_agent, created_at)
           values (${fenceProposal}, ${cid}, 'ACCEPTED', 'Elena Martinez', 'elena.martinez@example.com', 'Elena Martinez', ${fp.total}, '203.0.113.24', 'Mobile Safari (demo)', ${daysAgo(15)})`;
  await tx`insert into proposal_events (proposal_id, company_id, event_type, created_at) values
           (${fenceProposal}, ${cid}, 'SENT', ${daysAgo(18)}), (${fenceProposal}, ${cid}, 'VIEWED', ${daysAgo(17)}), (${fenceProposal}, ${cid}, 'ACCEPTED', ${daysAgo(15)})`;

  // Actual vs estimated for completed projects.
  async function actuals(estimateId: string, projectId: string, factor: { qty: number; mat: number; hours: number; equip: number; sub: number }) {
    const rows = await tx<{ id: string; assemblyCode: string; name: string; inputs: Record<string, number>; snapshot: { primaryInput: string; inputs: { key: string; unit: string }[] }; result: { totals: { material: number; laborHours: number; labor: number; equipment: number; subcontractor: number; direct: number } } }[]>`
      select id, assembly_code, name, inputs, snapshot, result from estimate_assemblies where estimate_id = ${estimateId}`;
    for (const r of rows) {
      const t = r.result.totals;
      const unit = r.snapshot.inputs.find((i) => i.key === r.snapshot.primaryInput)?.unit ?? "EA";
      const qty = r.inputs[r.snapshot.primaryInput] ?? null;
      const actualLabor = t.labor * factor.hours;
      const actual = t.material * factor.mat + actualLabor + t.equipment * factor.equip + t.subcontractor * factor.sub;
      await tx`
        insert into historical_actual_costs (company_id, project_id, estimate_id, estimate_assembly_id, assembly_code, description, unit,
          estimated_quantity, actual_quantity, estimated_material, actual_material, estimated_labor_hours, actual_labor_hours,
          estimated_labor_cost, actual_labor_cost, estimated_equipment, actual_equipment, estimated_subcontractor, actual_subcontractor,
          estimated_total, actual_total, recorded_by)
        values (${cid}, ${projectId}, ${estimateId}, ${r.id}, ${r.assemblyCode}, ${r.name}, ${unit}, ${qty}, ${qty !== null ? qty * factor.qty : null},
          ${t.material}, ${Math.round(t.material * factor.mat * 100) / 100}, ${t.laborHours}, ${Math.round(t.laborHours * factor.hours * 100) / 100},
          ${t.labor}, ${Math.round(actualLabor * 100) / 100}, ${t.equipment}, ${Math.round(t.equipment * factor.equip * 100) / 100},
          ${t.subcontractor}, ${Math.round(t.subcontractor * factor.sub * 100) / 100}, ${t.direct}, ${Math.round(actual * 100) / 100}, ${userId})`;
    }
  }
  await actuals(drive.estimateId, drive.projectId, { qty: 1.02, mat: 1.06, hours: 1.12, equip: 1, sub: 1 });
  await actuals(floor.estimateId, floor.projectId, { qty: 1, mat: 0.97, hours: 0.92, equip: 1, sub: 1 });
  await tx`update projects set completed_at = ${daysAgo(60)} where id = ${drive.projectId}`;
  await tx`update projects set completed_at = ${daysAgo(35)} where id = ${floor.projectId}`;
  // Invoice-backed actual cost observation from the completed driveway (company private).
  await tx`insert into pricing_observations (cost_item_id, company_id, source_type, price, unit, observed_at, verification_status, postal_code, metadata, created_by)
           values (${refs.itemIds.get("MT-READYMIX-4000")!}, ${cid}, 'COMPLETED_JOB_ACTUAL', 181.5, 'CY', ${daysAgo(62)}, 'VERIFIED', '33604', ${tx.json({ project: "Patel Driveway Replacement" })}, ${userId})`;

  // Catalog search analytics (real recorded events from the demo session).
  const searches: [string, number, string | null][] = [
    ["impact window", 3, "windows_doors"], ["shingle tear-off", 2, "roofing"], ["200 amp panel", 1, "electrical"], ["vinyl fence", 4, "fencing"],
    ["4 inch slab", 2, "concrete"], ["drywall", 8, "drywall"], ["pergola", 0, "carpentry"], ["pergola kit", 0, "carpentry"], ["pool screen enclosure", 0, null],
    ["pool screen enclosure", 0, null], ["pool screen enclosure", 0, null], ["hurricane shutters", 0, "windows_doors"], ["hurricane shutters", 0, "windows_doors"],
    ["epoxy garage floor", 0, "flooring"], ["solar panels", 0, "electrical"],
  ];
  for (const [i, [q, n, trade]] of searches.entries()) {
    await tx`insert into catalog_search_events (company_id, user_id, query, trade_key, result_count, created_at) values (${cid}, ${userId}, ${q}, ${trade}, ${n}, ${daysAgo(i % 9)})`;
    if (n === 0) {
      await tx`insert into catalog_missing_item_requests (company_id, user_id, query, normalized_query, trade_key, custom_item_created, created_at)
               values (${cid}, ${userId}, ${q}, ${q.toLowerCase().trim()}, ${trade}, ${q === "pergola kit"}, ${daysAgo(i % 9)})`;
    }
  }

  // Publish a newer catalog version of Drip edge so the roof estimate can demonstrate "update to latest catalog".
  const [drip] = await tx<{ id: string; lineageId: string }[]>`select id, lineage_id from assemblies where code = 'RF-DRIP' and company_id is null and is_current`;
  const [v2exists] = await tx`select 1 from assemblies where lineage_id = ${drip.lineageId} and version = 2`;
  if (!v2exists) {
    await tx`update assemblies set is_current = false where id = ${drip.id}`;
    const [v2] = await tx<{ id: string }[]>`
      insert into assemblies (company_id, lineage_id, version, code, name, description, division_id, category_id, trade_key, estimate_unit, primary_input,
        inputs, derived, tags, status, is_current, published_at, notes)
      select company_id, lineage_id, 2, code, name, description || ' v2 adds 10% waste for laps and corners.', division_id, category_id, trade_key,
        estimate_unit, primary_input, inputs, derived, tags, 'PUBLISHED', true, now(), 'Version 2: waste allowance for laps and corners.'
      from assemblies where id = ${drip.id} returning id`;
    await tx`
      insert into assembly_components (assembly_id, component_key, display_order, name, cost_type, cost_item_id, labor_role_id, productivity_rate_id,
        sub_assembly_lineage_id, sub_assembly_inputs, quantity_formula, unit, waste_percent, apply_waste_to_labor, round_up, is_optional, default_enabled, notes)
      select ${v2.id}, component_key, display_order, name, cost_type, cost_item_id, labor_role_id, productivity_rate_id, sub_assembly_lineage_id,
        sub_assembly_inputs, quantity_formula, unit, case when cost_type = 'MATERIAL' then 10 else waste_percent end, apply_waste_to_labor, round_up,
        is_optional, default_enabled, notes
      from assembly_components where assembly_id = ${drip.id}`;
  }

  // A draft Industry assembly awaiting review (admin console data quality).
  const [draftExists] = await tx`select 1 from assemblies where code = 'RF-SKYLIGHT' and company_id is null`;
  if (!draftExists) {
    await tx`insert into assemblies (code, name, description, trade_key, estimate_unit, primary_input, inputs, status)
             values ('RF-SKYLIGHT', 'Skylight replacement', 'Draft: curb-mount skylight with flashing kit. Components pending review.', 'roofing', 'EA', 'count',
                     ${tx.json([{ key: "count", label: "Skylights", unit: "EA", required: true, defaultValue: 1 }])}, 'IN_REVIEW')`;
  }

  console.log(`Demo company ready: demo@industryestimating.com / demo-password-2026 (owner), estimator@industryestimating.com / demo-password-2026`);
  console.log(`Industry admin: admin@industryestimating.com / industry-admin-2026`);
  void tradeLabel;
}

/** Production: one Industry admin from the environment. An existing user is promoted; its password is left alone. */
async function seedProductionAdmin(tx: Tx) {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!email) {
    console.log("ADMIN_EMAIL not set: no Industry admin created.");
    return;
  }
  const [existing] = await tx<{ id: string }[]>`select id from users where lower(email) = ${email}`;
  if (!existing && password.length < 12) throw new Error("Set ADMIN_PASSWORD (at least 12 characters) to create the Industry admin.");
  const id = existing?.id ?? (await ensureUser(tx, email, "Industry Admin", password));
  await tx`insert into platform_admins (user_id) values (${id}) on conflict do nothing`;
  console.log(`Industry admin ready: ${email}`);
}

async function main() {
  const production = process.argv.includes("--production");
  if (process.env.NODE_ENV === "production" && !production) {
    throw new Error("Refusing to create demo accounts with NODE_ENV=production. Use `npm run db:seed:production`.");
  }
  const sql = createSql();
  try {
    const refs = await sql.begin(async (tx) => seedCatalog(tx));
    if (production) {
      await sql.begin(async (tx) => seedProductionAdmin(tx));
    } else if (!process.argv.includes("--catalog-only")) {
      await sql.begin(async (tx) => seedDemo(tx, refs));
    }
    const [{ a }] = await sql<{ a: number }[]>`select count(*)::int as a from assemblies where company_id is null`;
    console.log(`Seed complete. Industry assemblies in catalog: ${a}`);
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
