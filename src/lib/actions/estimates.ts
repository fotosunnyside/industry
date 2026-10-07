"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/lib/db";
import { requireEditor, pricingSettingsFrom, type CompanyContext } from "@/lib/auth/context";
import { interpretScope, resolveScopeProposal, type ScopeProposalItem } from "@/lib/ai/interpret";
import { ScopeInterpretationSchema, type ScopeInterpretation } from "@/lib/ai/schema";
import {
  addAssemblyToEstimate,
  createEstimateRecord,
  ESTIMATE_STATUSES,
  logActivity,
  pricingContextFor,
  recalculateEstimate,
  ensureSection,
} from "@/lib/data/estimates";
import { buildAssemblySnapshot } from "@/lib/data/snapshots";
import { diffSnapshots, validatePricingSettings, type AssemblySnapshot, type SnapshotChange } from "@/lib/engine";
import { PLANS } from "@/lib/billing/plans";
import type { Tx } from "@/lib/db";
import { run, UserError, type ActionResult } from "./helpers";

const uuid = z.string().uuid();

async function ctxForEstimate(tx: Tx, estimateId: string, ctx: CompanyContext) {
  const [e] = await tx<{ id: string; projectId: string; postalCode: string | null }[]>`
    select e.id, e.project_id, p.postal_code from estimates e join projects p on p.id = e.project_id where e.id = ${estimateId} and e.company_id = ${ctx.company.id}`;
  if (!e) throw new UserError("Estimate not found.");
  return { estimate: e, pricing: pricingContextFor(ctx.company.id, ctx.settings, ctx.company, e.projectId, e.postalCode) };
}

function touch(estimateId: string) {
  revalidatePath(`/app/estimates/${estimateId}`);
}

// ─────────────── Scope interpretation ───────────────

export async function interpretScopeAction(description: string): Promise<ActionResult<{ interpretation: ScopeInterpretation; items: ScopeProposalItem[] }>> {
  return run(async () => {
    const ctx = await requireEditor();
    const text = z.string().trim().min(8, "Describe the work in a sentence or two.").max(4000).parse(description);
    return withTenant(ctx.user.id, async (tx) => {
      const interpretation = await interpretScope(tx, { companyId: ctx.company.id, description: text, aiEntitled: ctx.can.aiScope });
      const items = await resolveScopeProposal(tx, ctx.company.id, interpretation);
      return { interpretation, items };
    });
  });
}

export async function templateScopeAction(templateId: string): Promise<ActionResult<{ interpretation: ScopeInterpretation; items: ScopeProposalItem[]; name: string }>> {
  return run(async () => {
    const ctx = await requireEditor();
    uuid.parse(templateId);
    return withTenant(ctx.user.id, async (tx) => {
      const [t] = await tx<{ name: string; projectType: string | null; description: string | null }[]>`select name, project_type, description from templates where id = ${templateId}`;
      if (!t) throw new UserError("Template not found.");
      const rows = await tx<{ assemblyCode: string; tradeKey: string; defaultInputs: Record<string, number>; modifierSelections: Record<string, string> }[]>`
        select i.assembly_code, s.trade_key, i.default_inputs, i.modifier_selections from template_items i join template_sections s on s.id = i.template_section_id
        where s.template_id = ${templateId} order by s.display_order, i.display_order`;
      const interpretation: ScopeInterpretation = {
        provider: "keyword",
        projectType: t.projectType ?? t.name,
        summary: t.description ?? t.name,
        trades: [...new Set(rows.map((r) => r.tradeKey))],
        scopes: rows.map((r) => ({
          assemblyCode: r.assemblyCode,
          trade: r.tradeKey,
          reason: `From template “${t.name}”`,
          confidence: "high",
          selected: true,
          inputs: Object.entries(r.defaultInputs).map(([key, value]) => ({ key, value, source: "DEFAULT" as const, note: "Template default — confirm" })),
          modifierSelections: r.modifierSelections,
        })),
        questions: [],
        notes: [`Started from the “${t.name}” template. Enter your measurements below.`],
      };
      const items = await resolveScopeProposal(tx, ctx.company.id, interpretation);
      return { interpretation, items, name: t.name };
    });
  });
}

export async function scopeItemForAssemblyAction(code: string): Promise<ActionResult<ScopeProposalItem>> {
  return run(async () => {
    const ctx = await requireEditor();
    const c = z.string().min(1).max(40).parse(code);
    return withTenant(ctx.user.id, async (tx) => {
      const [a] = await tx<{ tradeKey: string }[]>`select trade_key from assemblies where code = ${c} limit 1`;
      if (!a) throw new UserError("Assembly not found.");
      const items = await resolveScopeProposal(tx, ctx.company.id, {
        provider: "keyword",
        projectType: "",
        summary: "",
        trades: [a.tradeKey],
        scopes: [{ assemblyCode: c, trade: a.tradeKey, reason: "Added by estimator", confidence: "high", selected: true, inputs: [] }],
        questions: [],
        notes: [],
      });
      if (!items[0]) throw new UserError("Assembly is not available to your company.");
      return items[0];
    });
  });
}

// ─────────────── Create estimate ───────────────

const CreateSchema = z.object({
  projectName: z.string().trim().min(2, "Name the project.").max(160),
  projectType: z.string().trim().max(80).optional(),
  description: z.string().max(4000).optional(),
  existingProjectId: z.string().uuid().optional().nullable(),
  clientId: z.string().uuid().optional().nullable(),
  newClient: z
    .object({
      firstName: z.string().trim().max(80).optional(),
      lastName: z.string().trim().max(80).optional(),
      companyName: z.string().trim().max(120).optional(),
      email: z.string().trim().email().max(254).optional().or(z.literal("")),
      phone: z.string().trim().max(40).optional(),
    })
    .optional()
    .nullable(),
  address: z.object({ line1: z.string().max(200).optional(), city: z.string().max(100).optional(), state: z.string().max(40).optional(), postalCode: z.string().max(12).optional() }).optional(),
  source: z.enum(["DESCRIPTION", "TEMPLATE", "MANUAL", "PLANS", "PHOTOS"]),
  interpretation: ScopeInterpretationSchema.optional().nullable(),
  scopes: z
    .array(
      z.object({
        assemblyId: z.string().uuid(),
        inputs: z.record(z.string(), z.number().finite().nonnegative().nullable()),
        modifierSelections: z.record(z.string(), z.string()).optional(),
        reason: z.string().max(400),
        source: z.enum(["AI_SCOPE", "KEYWORD_SCOPE", "TEMPLATE", "ESTIMATOR", "REVIEW_SUGGESTION"]),
      }),
    )
    .max(80),
  fileIds: z.array(z.string().uuid()).max(30).optional(),
});

export async function createEstimateAction(input: z.input<typeof CreateSchema>): Promise<ActionResult<{ estimateId: string }>> {
  return run(async () => {
    const ctx = await requireEditor();
    const d = CreateSchema.parse(input);
    const limit = PLANS[ctx.plan].limits.estimatesPerMonth;
    return withTenant(ctx.user.id, async (tx) => {
      if (limit !== null) {
        const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from estimates where company_id = ${ctx.company.id} and created_at >= date_trunc('month', now())`;
        if (n >= limit) throw new UserError(`The Free plan includes ${limit} estimates per month. Upgrade to Solo for unlimited estimates.`);
      }
      let clientId = d.clientId ?? null;
      if (!clientId && d.newClient && (d.newClient.firstName || d.newClient.lastName || d.newClient.companyName)) {
        const c = d.newClient;
        const addr = [d.address?.line1, d.address?.city, d.address?.state, d.address?.postalCode].filter(Boolean).join(", ") || null;
        const [row] = await tx<{ id: string }[]>`
          insert into clients (company_id, first_name, last_name, company_name, email, phone, project_address, created_by)
          values (${ctx.company.id}, ${c.firstName || null}, ${c.lastName || null}, ${c.companyName || null}, ${c.email || null}, ${c.phone || null}, ${addr}, ${ctx.user.id})
          returning id`;
        clientId = row.id;
      }
      let projectId = d.existingProjectId ?? null;
      if (projectId) {
        const [p] = await tx`select 1 from projects where id = ${projectId} and company_id = ${ctx.company.id}`;
        if (!p) throw new UserError("Project not found.");
        await tx`update projects set status = case when status in ('LEAD') then 'ESTIMATING' else status end where id = ${projectId}`;
      } else {
        const [p] = await tx<{ id: string }[]>`
          insert into projects (company_id, client_id, name, address_line1, city, state, postal_code, project_type, status, description, source, created_by)
          values (${ctx.company.id}, ${clientId}, ${d.projectName}, ${d.address?.line1 || null}, ${d.address?.city || null}, ${d.address?.state || null},
            ${d.address?.postalCode || null}, ${d.projectType || null}, 'ESTIMATING', ${d.description || null}, ${d.source}, ${ctx.user.id})
          returning id`;
        projectId = p.id;
      }
      const estimateId = await createEstimateRecord(tx, {
        companyId: ctx.company.id,
        userId: ctx.user.id,
        projectId,
        title: d.projectName,
        description: d.description ?? null,
        scopeInterpretation: d.interpretation ?? null,
        pricing: pricingSettingsFrom(ctx.settings),
      });
      const pricing = pricingContextFor(ctx.company.id, ctx.settings, ctx.company, projectId, d.address?.postalCode || null);
      for (const s of d.scopes) {
        await addAssemblyToEstimate(tx, {
          estimateId,
          companyId: ctx.company.id,
          userId: ctx.user.id,
          assemblyId: s.assemblyId,
          inputs: s.inputs,
          modifierSelections: s.modifierSelections,
          inclusionReason: s.reason,
          source: s.source,
          pricing,
        });
      }
      if (d.fileIds?.length) await tx`update uploaded_files set project_id = ${projectId}, estimate_id = ${estimateId} where id = any(${d.fileIds}) and company_id = ${ctx.company.id}`;
      await recalculateEstimate(tx, estimateId);
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "estimate", entityId: estimateId, action: "created", summary: `Created estimate “${d.projectName}”` });
      return { estimateId };
    });
  });
}

// ─────────────── Workspace edits ───────────────

export async function updateAssemblyInputsAction(
  estimateAssemblyId: string,
  inputs: Record<string, number | null>,
  modifierSelections?: Record<string, string>,
): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    uuid.parse(estimateAssemblyId);
    const clean = z.record(z.string(), z.number().finite().nonnegative().nullable()).parse(inputs);
    const mods = z.record(z.string(), z.string()).optional().parse(modifierSelections);
    const estimateId = await withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx<{ estimateId: string }[]>`
        update estimate_assemblies set inputs = inputs || ${tx.json(clean)}, modifier_selections = case when ${mods ? tx.json(mods) : null}::jsonb is null then modifier_selections else ${mods ? tx.json(mods) : null}::jsonb end
        where id = ${estimateAssemblyId} and company_id = ${ctx.company.id} returning estimate_id`;
      if (!row) throw new UserError("Line not found.");
      await recalculateEstimate(tx, row.estimateId);
      return row.estimateId;
    });
    touch(estimateId);
    return undefined;
  });
}

const OverrideSchema = z.object({
  quantity: z.number().finite().nonnegative().nullable().optional(),
  unitCost: z.number().finite().nonnegative().nullable().optional(),
  hoursPerUnit: z.number().finite().nonnegative().nullable().optional(),
  laborRate: z.number().finite().nonnegative().nullable().optional(),
  wastePercent: z.number().finite().min(0).max(100).nullable().optional(),
  enabled: z.boolean().nullable().optional(),
});

export async function updateComponentOverrideAction(
  estimateAssemblyId: string,
  componentKey: string,
  overrides: z.input<typeof OverrideSchema>,
  options: { saveToCompanyCatalog?: boolean; applyToProject?: boolean } = {},
): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    uuid.parse(estimateAssemblyId);
    const ov = OverrideSchema.parse(overrides);
    const estimateId = await withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx<{ estimateId: string; overrides: Record<string, unknown>; costItemId: string | null; unit: string; projectId: string }[]>`
        select a.estimate_id, s.overrides, s.cost_item_id, s.unit, e.project_id
        from estimate_component_snapshots s join estimate_assemblies a on a.id = s.estimate_assembly_id join estimates e on e.id = a.estimate_id
        where s.estimate_assembly_id = ${estimateAssemblyId} and s.component_key = ${componentKey} and a.company_id = ${ctx.company.id}`;
      if (!row) throw new UserError("Component not found.");
      const merged: Record<string, unknown> = { ...row.overrides };
      for (const [k, v] of Object.entries(ov)) {
        if (v === null) delete merged[k];
        else if (v !== undefined) merged[k] = v;
      }
      await tx`update estimate_component_snapshots set overrides = ${tx.json(merged as Parameters<typeof tx.json>[0])}
               where estimate_assembly_id = ${estimateAssemblyId} and component_key = ${componentKey}`;
      if (ov.unitCost !== undefined && ov.unitCost !== null && row.costItemId) {
        if (options.saveToCompanyCatalog) {
          if (!ctx.can.companyCatalog) throw new UserError("Saving to the Company Cost Catalog is included in Solo and above.");
          await tx`insert into company_cost_items (company_id, cost_item_id, unit_cost, unit, updated_by) values (${ctx.company.id}, ${row.costItemId}, ${ov.unitCost}, ${row.unit}, ${ctx.user.id})
                   on conflict (company_id, cost_item_id) do update set unit_cost = excluded.unit_cost, unit = excluded.unit, updated_by = excluded.updated_by`;
          await tx`insert into pricing_observations (cost_item_id, company_id, source_type, price, unit, observed_at, verification_status, created_by, metadata)
                   values (${row.costItemId}, ${ctx.company.id}, 'COMPANY_ENTERED', ${ov.unitCost}, ${row.unit}, now(), 'VERIFIED', ${ctx.user.id}, ${tx.json({ via: "estimate" })})`;
        }
        if (options.applyToProject) {
          await tx`insert into project_cost_overrides (company_id, project_id, cost_item_id, unit_cost, unit, created_by)
                   values (${ctx.company.id}, ${row.projectId}, ${row.costItemId}, ${ov.unitCost}, ${row.unit}, ${ctx.user.id})
                   on conflict (project_id, cost_item_id) do update set unit_cost = excluded.unit_cost, unit = excluded.unit`;
        }
      }
      await recalculateEstimate(tx, row.estimateId);
      return row.estimateId;
    });
    touch(estimateId);
    return undefined;
  });
}

export async function addAssemblyToEstimateAction(estimateId: string, assemblyId: string, inputs: Record<string, number | null> = {}, source: "ESTIMATOR" | "REVIEW_SUGGESTION" = "ESTIMATOR", reason?: string): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const ctx = await requireEditor();
    uuid.parse(estimateId);
    uuid.parse(assemblyId);
    const id = await withTenant(ctx.user.id, async (tx) => {
      const { pricing } = await ctxForEstimate(tx, estimateId, ctx);
      const newId = await addAssemblyToEstimate(tx, {
        estimateId,
        companyId: ctx.company.id,
        userId: ctx.user.id,
        assemblyId,
        inputs,
        inclusionReason: reason ?? (source === "REVIEW_SUGGESTION" ? "Added from Review My Estimate" : "Added by estimator"),
        source,
        pricing,
      });
      await recalculateEstimate(tx, estimateId);
      return newId;
    });
    touch(estimateId);
    return { id };
  });
}

export async function removeEstimateAssemblyAction(estimateAssemblyId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const estimateId = await withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx<{ estimateId: string; sectionId: string }[]>`delete from estimate_assemblies where id = ${estimateAssemblyId} and company_id = ${ctx.company.id} returning estimate_id, section_id`;
      if (!row) throw new UserError("Line not found.");
      await tx`delete from estimate_sections s where s.id = ${row.sectionId}
               and not exists (select 1 from estimate_assemblies where section_id = s.id) and not exists (select 1 from estimate_items where section_id = s.id)`;
      await recalculateEstimate(tx, row.estimateId);
      return row.estimateId;
    });
    touch(estimateId);
    return undefined;
  });
}

export async function renameEstimateAssemblyAction(estimateAssemblyId: string, name: string, customerDescription: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const n = z.string().trim().min(1).max(160).parse(name);
    const desc = z.string().max(2000).parse(customerDescription);
    const estimateId = await withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx<{ estimateId: string }[]>`update estimate_assemblies set name = ${n}, customer_description = ${desc || null} where id = ${estimateAssemblyId} and company_id = ${ctx.company.id} returning estimate_id`;
      if (!row) throw new UserError("Line not found.");
      return row.estimateId;
    });
    touch(estimateId);
    return undefined;
  });
}

const ItemSchema = z.object({
  description: z.string().trim().min(1).max(300),
  costType: z.enum(["MATERIAL", "LABOR", "EQUIPMENT", "SUBCONTRACTOR", "ALLOWANCE", "OTHER"]),
  quantity: z.number().finite().nonnegative().nullable(),
  unit: z.string().trim().min(1).max(12),
  unitCost: z.number().finite().nonnegative().nullable(),
  laborHours: z.number().finite().nonnegative().nullable(),
  laborRate: z.number().finite().nonnegative().nullable(),
  tradeKey: z.string().max(40).optional(),
  notes: z.string().max(1000).optional().nullable(),
  costItemId: z.string().uuid().optional().nullable(),
});

export async function addEstimateItemAction(estimateId: string, item: z.input<typeof ItemSchema>): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const d = ItemSchema.parse(item);
    await withTenant(ctx.user.id, async (tx) => {
      await ctxForEstimate(tx, estimateId, ctx);
      const sectionId = await ensureSection(tx, estimateId, ctx.company.id, d.tradeKey ?? "general");
      await tx`insert into estimate_items (estimate_id, section_id, company_id, cost_item_id, description, cost_type, quantity, unit, unit_cost, labor_hours, labor_rate, notes, price_source, created_by)
               values (${estimateId}, ${sectionId}, ${ctx.company.id}, ${d.costItemId ?? null}, ${d.description}, ${d.costType}, ${d.quantity}, ${d.unit.toUpperCase()},
                       ${d.unitCost}, ${d.laborHours}, ${d.laborRate}, ${d.notes ?? null}, 'Entered by estimator', ${ctx.user.id})`;
      await recalculateEstimate(tx, estimateId);
    });
    touch(estimateId);
    return undefined;
  });
}

export async function updateEstimateItemAction(itemId: string, item: z.input<typeof ItemSchema>): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const d = ItemSchema.parse(item);
    const estimateId = await withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx<{ estimateId: string }[]>`
        update estimate_items set description = ${d.description}, cost_type = ${d.costType}, quantity = ${d.quantity}, unit = ${d.unit.toUpperCase()},
          unit_cost = ${d.unitCost}, labor_hours = ${d.laborHours}, labor_rate = ${d.laborRate}, notes = ${d.notes ?? null}
        where id = ${itemId} and company_id = ${ctx.company.id} returning estimate_id`;
      if (!row) throw new UserError("Item not found.");
      await recalculateEstimate(tx, row.estimateId);
      return row.estimateId;
    });
    touch(estimateId);
    return undefined;
  });
}

export async function removeEstimateItemAction(itemId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const estimateId = await withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx<{ estimateId: string }[]>`delete from estimate_items where id = ${itemId} and company_id = ${ctx.company.id} returning estimate_id`;
      if (!row) throw new UserError("Item not found.");
      await recalculateEstimate(tx, row.estimateId);
      return row.estimateId;
    });
    touch(estimateId);
    return undefined;
  });
}

/** "Save estimate item to catalog": creates a company custom cost item with the entered cost. */
export async function saveItemToCatalogAction(itemId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    if (!ctx.can.companyCatalog) throw new UserError("The Company Cost Catalog is included in Solo and above.");
    await withTenant(ctx.user.id, async (tx) => {
      const [it] = await tx<{ description: string; costType: string; unit: string; unitCost: number | null; laborRate: number | null; costItemId: string | null }[]>`
        select description, cost_type, unit, unit_cost, labor_rate, cost_item_id from estimate_items where id = ${itemId} and company_id = ${ctx.company.id}`;
      if (!it) throw new UserError("Item not found.");
      if (it.costItemId) throw new UserError("This line is already linked to a catalog item.");
      const price = it.costType === "LABOR" ? it.laborRate : it.unitCost;
      const code = `CO-${Date.now().toString(36).toUpperCase()}`;
      const [ci] = await tx<{ id: string }[]>`
        insert into cost_items (company_id, item_code, name, cost_type, default_unit, created_by) values (${ctx.company.id}, ${code}, ${it.description}, ${it.costType}, ${it.costType === "LABOR" ? "HR" : it.unit}, ${ctx.user.id}) returning id`;
      if (price !== null) {
        await tx`insert into company_cost_items (company_id, cost_item_id, unit_cost, unit, updated_by) values (${ctx.company.id}, ${ci.id}, ${price}, ${it.costType === "LABOR" ? "HR" : it.unit}, ${ctx.user.id})`;
        await tx`insert into pricing_observations (cost_item_id, company_id, source_type, price, unit, verification_status, created_by) values (${ci.id}, ${ctx.company.id}, 'COMPANY_ENTERED', ${price}, ${it.costType === "LABOR" ? "HR" : it.unit}, 'VERIFIED', ${ctx.user.id})`;
      }
      await tx`update estimate_items set cost_item_id = ${ci.id} where id = ${itemId}`;
      await tx`update catalog_missing_item_requests set custom_item_created = true, custom_item_id = ${ci.id}
               where company_id = ${ctx.company.id} and normalized_query = ${it.description.toLowerCase().trim()} and custom_item_created = false`;
    });
    return undefined;
  });
}

const PricingSchema = z.object({
  pricingMethod: z.enum(["MARKUP", "MARGIN"]),
  overheadPercent: z.number().min(0).max(300),
  markupPercent: z.number().min(0).max(1000),
  marginPercent: z.number().min(0).max(99.99),
  taxPercent: z.number().min(0).max(50),
  taxBasis: z.enum(["SELLING_PRICE", "MATERIALS", "NONE"]),
});

export async function updateEstimatePricingAction(estimateId: string, p: z.input<typeof PricingSchema>): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const d = PricingSchema.parse(p);
    const errs = validatePricingSettings(d);
    if (errs.length) throw new UserError(errs[0]);
    await withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx`update estimates set pricing_method = ${d.pricingMethod}, overhead_percent = ${d.overheadPercent}, markup_percent = ${d.markupPercent},
               margin_percent = ${d.marginPercent}, tax_percent = ${d.taxPercent}, tax_basis = ${d.taxBasis} where id = ${estimateId} and company_id = ${ctx.company.id} returning id`;
      if (!row) throw new UserError("Estimate not found.");
      await recalculateEstimate(tx, estimateId);
    });
    touch(estimateId);
    return undefined;
  });
}

export async function updateEstimateDetailsAction(estimateId: string, data: { title?: string; status?: string; internalNotes?: string | null }): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const d = z
      .object({ title: z.string().trim().min(1).max(160).optional(), status: z.enum(ESTIMATE_STATUSES).optional(), internalNotes: z.string().max(5000).nullable().optional() })
      .parse(data);
    await withTenant(ctx.user.id, async (tx) => {
      const [e] = await tx<{ projectId: string; status: string }[]>`select project_id, status from estimates where id = ${estimateId} and company_id = ${ctx.company.id}`;
      if (!e) throw new UserError("Estimate not found.");
      await tx`update estimates set title = coalesce(${d.title ?? null}, title), status = coalesce(${d.status ?? null}, status),
               internal_notes = case when ${d.internalNotes === undefined} then internal_notes else ${d.internalNotes ?? null} end where id = ${estimateId}`;
      if (d.status && d.status !== e.status) {
        const projectStatus: Record<string, string> = { READY: "ESTIMATE_READY", SENT: "PROPOSAL_SENT", ACCEPTED: "ACCEPTED", WON: "ACCEPTED", LOST: "LOST", DECLINED: "LOST" };
        if (projectStatus[d.status]) await tx`update projects set status = ${projectStatus[d.status]} where id = ${e.projectId} and status not in ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED')`;
        await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "estimate", entityId: estimateId, action: "status", summary: `Estimate marked ${d.status.toLowerCase()}` });
      }
    });
    touch(estimateId);
    return undefined;
  });
}

export async function reviewDecisionAction(estimateId: string, assemblyCode: string, decision: "DISMISSED" | "NOT_APPLICABLE"): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const dec = z.enum(["DISMISSED", "NOT_APPLICABLE"]).parse(decision);
    await withTenant(ctx.user.id, async (tx) => {
      await ctxForEstimate(tx, estimateId, ctx);
      await tx`insert into estimate_review_decisions (estimate_id, company_id, assembly_code, decision, decided_by)
               values (${estimateId}, ${ctx.company.id}, ${assemblyCode}, ${dec}, ${ctx.user.id})
               on conflict (estimate_id, assembly_code) do update set decision = excluded.decision`;
    });
    touch(estimateId);
    return undefined;
  });
}

export async function addReviewSuggestionAction(estimateId: string, assemblyCode: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    await withTenant(ctx.user.id, async (tx) => {
      const { pricing } = await ctxForEstimate(tx, estimateId, ctx);
      const [a] = await tx<{ id: string }[]>`
        select id from assemblies where code = ${assemblyCode} and ((company_id = ${ctx.company.id} and status <> 'DEPRECATED') or (company_id is null and status = 'PUBLISHED'))
        order by (company_id is not null) desc, version desc limit 1`;
      if (!a) throw new UserError("Assembly not available.");
      await addAssemblyToEstimate(tx, { estimateId, companyId: ctx.company.id, userId: ctx.user.id, assemblyId: a.id, inputs: {}, inclusionReason: "Added from Review My Estimate (potential item to review)", source: "REVIEW_SUGGESTION", pricing });
      await tx`insert into estimate_review_decisions (estimate_id, company_id, assembly_code, decision, decided_by) values (${estimateId}, ${ctx.company.id}, ${assemblyCode}, 'ADDED', ${ctx.user.id})
               on conflict (estimate_id, assembly_code) do update set decision = 'ADDED'`;
      await recalculateEstimate(tx, estimateId);
    });
    touch(estimateId);
    return undefined;
  });
}

// ─────────────── Catalog version updates (explicit, previewed) ───────────────

export async function previewLatestCatalogAction(estimateAssemblyId: string): Promise<ActionResult<{ changes: SnapshotChange[]; fromVersion: number; toVersion: number }>> {
  return run(async () => {
    const ctx = await requireEditor();
    return withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx<{ estimateId: string; snapshot: AssemblySnapshot; lineageId: string | null }[]>`
        select estimate_id, snapshot, assembly_lineage_id as lineage_id from estimate_assemblies where id = ${estimateAssemblyId} and company_id = ${ctx.company.id}`;
      if (!row?.lineageId) throw new UserError("This line isn't linked to a catalog assembly.");
      const { pricing } = await ctxForEstimate(tx, row.estimateId, ctx);
      const [latest] = await tx<{ id: string }[]>`
        select id from assemblies where lineage_id = ${row.lineageId} and ((company_id is null and status = 'PUBLISHED') or (company_id is not null and status <> 'DEPRECATED')) order by version desc limit 1`;
      if (!latest) throw new UserError("No published version available.");
      const next = await buildAssemblySnapshot(tx, latest.id, pricing);
      return { changes: diffSnapshots(row.snapshot, next), fromVersion: row.snapshot.version, toVersion: next.version };
    });
  });
}

export async function applyLatestCatalogAction(estimateAssemblyId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const estimateId = await withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx<{ estimateId: string; lineageId: string | null }[]>`
        select estimate_id, assembly_lineage_id as lineage_id from estimate_assemblies where id = ${estimateAssemblyId} and company_id = ${ctx.company.id}`;
      if (!row?.lineageId) throw new UserError("This line isn't linked to a catalog assembly.");
      const { pricing } = await ctxForEstimate(tx, row.estimateId, ctx);
      const [latest] = await tx<{ id: string }[]>`
        select id from assemblies where lineage_id = ${row.lineageId} and ((company_id is null and status = 'PUBLISHED') or (company_id is not null and status <> 'DEPRECATED')) order by version desc limit 1`;
      if (!latest) throw new UserError("No published version available.");
      const snap = await buildAssemblySnapshot(tx, latest.id, pricing);
      await tx`update estimate_assemblies set snapshot = ${tx.json(snap as unknown as Parameters<typeof tx.json>[0])}, assembly_id = ${latest.id}, assembly_version = ${snap.version}
               where id = ${estimateAssemblyId}`;
      // Keep estimator overrides for components that still exist; add rows for new ones; drop removed ones.
      await tx`delete from estimate_component_snapshots where estimate_assembly_id = ${estimateAssemblyId} and component_key <> all(${snap.components.map((c) => c.key)})`;
      for (const c of snap.components) {
        await tx`
          insert into estimate_component_snapshots (estimate_assembly_id, company_id, component_key, name, cost_type, quantity_formula, unit, waste_percent, cost_item_id,
            frozen_component, price_resolution, labor_rate_resolution, productivity_resolution)
          values (${estimateAssemblyId}, ${ctx.company.id}, ${c.key}, ${c.name}, ${c.costType}, ${c.quantityFormula}, ${c.unit}, ${c.wastePercent}, ${c.costItemId ?? null},
            ${tx.json(c as unknown as Parameters<typeof tx.json>[0])}, ${c.price ? tx.json(c.price as unknown as Parameters<typeof tx.json>[0]) : null},
            ${c.laborRate ? tx.json(c.laborRate as unknown as Parameters<typeof tx.json>[0]) : null}, ${c.productivity ? tx.json(c.productivity as unknown as Parameters<typeof tx.json>[0]) : null})
          on conflict (estimate_assembly_id, component_key) do update set name = excluded.name, cost_type = excluded.cost_type, quantity_formula = excluded.quantity_formula,
            unit = excluded.unit, waste_percent = excluded.waste_percent, cost_item_id = excluded.cost_item_id, frozen_component = excluded.frozen_component,
            price_resolution = excluded.price_resolution, labor_rate_resolution = excluded.labor_rate_resolution, productivity_resolution = excluded.productivity_resolution`;
      }
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "estimate", entityId: row.estimateId, action: "catalog_update", summary: `Updated “${snap.name}” to catalog v${snap.version}` });
      await recalculateEstimate(tx, row.estimateId);
      return row.estimateId;
    });
    touch(estimateId);
    return undefined;
  });
}

/** Re-resolve prices for an estimate line from the current company data (keeps catalog version). */
export async function refreshPricesAction(estimateAssemblyId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const estimateId = await withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx<{ estimateId: string; assemblyId: string | null; snapshot: AssemblySnapshot }[]>`
        select estimate_id, assembly_id, snapshot from estimate_assemblies where id = ${estimateAssemblyId} and company_id = ${ctx.company.id}`;
      if (!row?.assemblyId) throw new UserError("This line isn't linked to a catalog assembly.");
      const { pricing } = await ctxForEstimate(tx, row.estimateId, ctx);
      const fresh = await buildAssemblySnapshot(tx, row.assemblyId, pricing);
      // Same catalog version: only prices/rates/productivity are refreshed.
      const merged: AssemblySnapshot = {
        ...row.snapshot,
        capturedAt: fresh.capturedAt,
        components: row.snapshot.components.map((c) => {
          const f = fresh.components.find((x) => x.key === c.key);
          return f ? { ...c, price: f.price, laborRate: f.laborRate, productivity: f.productivity, subAssembly: f.subAssembly ?? c.subAssembly } : c;
        }),
      };
      await tx`update estimate_assemblies set snapshot = ${tx.json(merged as unknown as Parameters<typeof tx.json>[0])} where id = ${estimateAssemblyId}`;
      for (const c of merged.components) {
        await tx`update estimate_component_snapshots set frozen_component = ${tx.json(c as unknown as Parameters<typeof tx.json>[0])},
                   price_resolution = ${c.price ? tx.json(c.price as unknown as Parameters<typeof tx.json>[0]) : null},
                   labor_rate_resolution = ${c.laborRate ? tx.json(c.laborRate as unknown as Parameters<typeof tx.json>[0]) : null},
                   productivity_resolution = ${c.productivity ? tx.json(c.productivity as unknown as Parameters<typeof tx.json>[0]) : null}
                 where estimate_assembly_id = ${estimateAssemblyId} and component_key = ${c.key}`;
      }
      await recalculateEstimate(tx, row.estimateId);
      return row.estimateId;
    });
    touch(estimateId);
    return undefined;
  });
}

export async function duplicateEstimateAction(estimateId: string): Promise<ActionResult<{ estimateId: string }>> {
  return run(async () => {
    const ctx = await requireEditor();
    return withTenant(ctx.user.id, async (tx) => {
      const [e] = await tx<{ projectId: string; title: string }[]>`select project_id, title from estimates where id = ${estimateId} and company_id = ${ctx.company.id}`;
      if (!e) throw new UserError("Estimate not found.");
      const [{ num }] = await tx<{ num: string }[]>`select next_document_number(${ctx.company.id}, 'ESTIMATE') as num`;
      const [copy] = await tx<{ id: string }[]>`
        insert into estimates (company_id, project_id, estimate_number, title, status, description, scope_interpretation, pricing_method, overhead_percent, markup_percent,
          margin_percent, tax_percent, tax_basis, internal_notes, created_by)
        select company_id, project_id, ${num}, title || ' (copy)', 'DRAFT', description, scope_interpretation, pricing_method, overhead_percent, markup_percent,
          margin_percent, tax_percent, tax_basis, internal_notes, ${ctx.user.id} from estimates where id = ${estimateId} returning id`;
      const sections = await tx<{ id: string }[]>`select id from estimate_sections where estimate_id = ${estimateId}`;
      for (const s of sections) {
        const [ns] = await tx<{ id: string }[]>`insert into estimate_sections (estimate_id, company_id, name, trade_key, display_order)
          select ${copy.id}, company_id, name, trade_key, display_order from estimate_sections where id = ${s.id} returning id`;
        const eas = await tx<{ id: string }[]>`select id from estimate_assemblies where section_id = ${s.id}`;
        for (const ea of eas) {
          const [nea] = await tx<{ id: string }[]>`
            insert into estimate_assemblies (estimate_id, section_id, company_id, assembly_id, assembly_lineage_id, assembly_code, assembly_version, name, customer_description,
              inputs, modifier_selections, snapshot, inclusion_reason, source, display_order, created_by)
            select ${copy.id}, ${ns.id}, company_id, assembly_id, assembly_lineage_id, assembly_code, assembly_version, name, customer_description, inputs, modifier_selections,
              snapshot, inclusion_reason, source, display_order, ${ctx.user.id} from estimate_assemblies where id = ${ea.id} returning id`;
          await tx`insert into estimate_component_snapshots (estimate_assembly_id, company_id, component_key, name, cost_type, quantity_formula, unit, waste_percent, cost_item_id,
                     labor_role_id, productivity_rate_id, frozen_component, price_resolution, labor_rate_resolution, productivity_resolution, overrides)
                   select ${nea.id}, company_id, component_key, name, cost_type, quantity_formula, unit, waste_percent, cost_item_id, labor_role_id, productivity_rate_id,
                     frozen_component, price_resolution, labor_rate_resolution, productivity_resolution, overrides
                   from estimate_component_snapshots where estimate_assembly_id = ${ea.id}`;
        }
        await tx`insert into estimate_items (estimate_id, section_id, company_id, cost_item_id, description, cost_type, quantity, unit, unit_cost, labor_hours, labor_rate, price_source, notes, display_order, created_by)
                 select ${copy.id}, ${ns.id}, company_id, cost_item_id, description, cost_type, quantity, unit, unit_cost, labor_hours, labor_rate, price_source, notes, display_order, ${ctx.user.id}
                 from estimate_items where section_id = ${s.id}`;
      }
      await recalculateEstimate(tx, copy.id);
      return { estimateId: copy.id };
    });
  });
}

export async function deleteEstimateAction(estimateId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    await withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx`delete from estimates where id = ${estimateId} and company_id = ${ctx.company.id} returning id`;
      if (!row) throw new UserError("Estimate not found.");
    });
    revalidatePath("/app");
    return undefined;
  });
}

/** Save an estimate's scope structure (assemblies + measurements) as a reusable company template. */
export async function saveEstimateAsTemplateAction(estimateId: string, name: string): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const ctx = await requireEditor();
    if (!ctx.can.reusableAssemblies) throw new UserError("Company templates are included in Solo and above.");
    const n = z.string().trim().min(2).max(120).parse(name);
    return withTenant(ctx.user.id, async (tx) => {
      const [e] = await tx<{ description: string | null }[]>`select description from estimates where id = ${estimateId} and company_id = ${ctx.company.id}`;
      if (!e) throw new UserError("Estimate not found.");
      const sections = await tx<{ id: string; name: string; tradeKey: string; displayOrder: number }[]>`select id, name, trade_key, display_order from estimate_sections where estimate_id = ${estimateId} order by display_order`;
      const [t] = await tx<{ id: string }[]>`
        insert into templates (company_id, name, description, trade_key, project_type, sample_description, created_by)
        values (${ctx.company.id}, ${n}, ${"Saved from an estimate"}, ${sections[0]?.tradeKey ?? "general"}, ${n}, ${e.description}, ${ctx.user.id}) returning id`;
      for (const s of sections) {
        const [ts] = await tx<{ id: string }[]>`insert into template_sections (template_id, name, trade_key, display_order) values (${t.id}, ${s.name}, ${s.tradeKey}, ${s.displayOrder}) returning id`;
        const lines = await tx<{ assemblyCode: string; inputs: Record<string, number | null>; modifierSelections: Record<string, string>; displayOrder: number }[]>`
          select assembly_code, inputs, modifier_selections, display_order from estimate_assemblies where section_id = ${s.id} order by display_order`;
        for (const l of lines) {
          const inputs = Object.fromEntries(Object.entries(l.inputs).filter(([, v]) => typeof v === "number"));
          await tx`insert into template_items (template_section_id, assembly_code, default_inputs, modifier_selections, display_order)
                   values (${ts.id}, ${l.assemblyCode}, ${tx.json(inputs)}, ${tx.json(l.modifierSelections)}, ${l.displayOrder})`;
        }
      }
      return { id: t.id };
    });
  });
}

export async function deleteTemplateAction(templateId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    await withTenant(ctx.user.id, async (tx) => {
      const [r] = await tx`delete from templates where id = ${templateId} and company_id = ${ctx.company.id} returning id`;
      if (!r) throw new UserError("Only company templates can be deleted.");
    });
    revalidatePath("/app/templates");
    return undefined;
  });
}
