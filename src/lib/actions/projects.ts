"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/lib/db";
import { requireEditor } from "@/lib/auth/context";
import { logActivity, PROJECT_STATUSES } from "@/lib/data/estimates";
import { storeFile } from "@/lib/storage";
import { run, UserError, type ActionResult } from "./helpers";

const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));

const ClientSchema = z
  .object({
    firstName: opt(80),
    lastName: opt(80),
    companyName: opt(120),
    email: z.string().trim().max(254).optional().transform((v) => (v ? v : null)).pipe(z.string().email("Enter a valid email.").nullable()),
    phone: opt(40),
    projectAddress: opt(300),
    billingAddress: opt(300),
    notes: opt(4000),
  })
  .refine((c) => c.firstName || c.lastName || c.companyName, { message: "Enter a name or company." });

export async function saveClientAction(clientId: string | null, form: FormData): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const ctx = await requireEditor();
    const d = ClientSchema.parse(Object.fromEntries(form.entries()));
    const id = await withTenant(ctx.user.id, async (tx) => {
      if (clientId) {
        const [row] = await tx<{ id: string }[]>`
          update clients set first_name = ${d.firstName}, last_name = ${d.lastName}, company_name = ${d.companyName}, email = ${d.email}, phone = ${d.phone},
            project_address = ${d.projectAddress}, billing_address = ${d.billingAddress}, notes = ${d.notes}
          where id = ${clientId} and company_id = ${ctx.company.id} returning id`;
        if (!row) throw new UserError("Client not found.");
        return row.id;
      }
      const [row] = await tx<{ id: string }[]>`
        insert into clients (company_id, first_name, last_name, company_name, email, phone, project_address, billing_address, notes, created_by)
        values (${ctx.company.id}, ${d.firstName}, ${d.lastName}, ${d.companyName}, ${d.email}, ${d.phone}, ${d.projectAddress}, ${d.billingAddress}, ${d.notes}, ${ctx.user.id})
        returning id`;
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "client", entityId: row.id, action: "created", summary: `Added client ${[d.firstName, d.lastName].filter(Boolean).join(" ") || d.companyName}` });
      return row.id;
    });
    revalidatePath("/app/clients");
    return { id };
  });
}

export async function deleteClientAction(clientId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    await withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx`delete from clients where id = ${clientId} and company_id = ${ctx.company.id} returning id`;
      if (!row) throw new UserError("Client not found.");
    });
    revalidatePath("/app/clients");
    return undefined;
  });
}

export async function createProjectAction(form: FormData): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const ctx = await requireEditor();
    const d = z
      .object({ name: z.string().trim().min(2).max(160), clientId: z.string().uuid().optional().or(z.literal("")), projectType: opt(80), addressLine1: opt(200), city: opt(100), state: opt(40), postalCode: opt(12), description: opt(4000) })
      .parse(Object.fromEntries(form.entries()));
    const id = await withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx<{ id: string }[]>`
        insert into projects (company_id, client_id, name, project_type, address_line1, city, state, postal_code, description, status, created_by)
        values (${ctx.company.id}, ${d.clientId || null}, ${d.name}, ${d.projectType}, ${d.addressLine1}, ${d.city}, ${d.state}, ${d.postalCode}, ${d.description}, 'LEAD', ${ctx.user.id})
        returning id`;
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "project", entityId: row.id, action: "created", summary: `Created project ${d.name}` });
      return row.id;
    });
    revalidatePath("/app/projects");
    return { id };
  });
}

export async function updateProjectStatusAction(projectId: string, status: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const s = z.enum(PROJECT_STATUSES).parse(status);
    await withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx<{ name: string }[]>`
        update projects set status = ${s}, completed_at = case when ${s} = 'COMPLETED' then coalesce(completed_at, now()) else completed_at end
        where id = ${projectId} and company_id = ${ctx.company.id} returning name`;
      if (!row) throw new UserError("Project not found.");
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "project", entityId: projectId, action: "status", summary: `${row.name} → ${s.replace(/_/g, " ").toLowerCase()}` });
    });
    revalidatePath(`/app/projects/${projectId}`);
    return undefined;
  });
}

const num = z.number().finite().nonnegative().nullable();
const ActualSchema = z.object({
  description: z.string().trim().min(1).max(300),
  unit: z.string().max(12).nullable(),
  actualQuantity: num,
  actualMaterial: num,
  actualLaborHours: num,
  actualLaborCost: num,
  actualEquipment: num,
  actualSubcontractor: num,
  notes: z.string().max(2000).nullable().optional(),
});

/** Creates actual-cost rows for each assembly on the project's winning/latest estimate (pre-filled with estimated values). */
export async function startActualsAction(projectId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    await withTenant(ctx.user.id, async (tx) => {
      const [e] = await tx<{ id: string }[]>`
        select id from estimates where project_id = ${projectId} and company_id = ${ctx.company.id}
        order by (status in ('ACCEPTED', 'WON')) desc, created_at desc limit 1`;
      if (!e) throw new UserError("This project has no estimate yet.");
      const rows = await tx<{ id: string; assemblyCode: string; name: string; inputs: Record<string, number>; snapshot: { primaryInput: string; inputs: { key: string; unit: string }[] }; result: { totals: { material: number; laborHours: number; labor: number; equipment: number; subcontractor: number; allowance: number; other: number; direct: number } } | null }[]>`
        select id, assembly_code, name, inputs, snapshot, result from estimate_assemblies where estimate_id = ${e.id}
          and id not in (select estimate_assembly_id from historical_actual_costs where estimate_assembly_id is not null)`;
      for (const r of rows) {
        const t = r.result?.totals;
        const unit = r.snapshot.inputs.find((i) => i.key === r.snapshot.primaryInput)?.unit ?? null;
        await tx`
          insert into historical_actual_costs (company_id, project_id, estimate_id, estimate_assembly_id, assembly_code, description, unit, estimated_quantity,
            estimated_material, estimated_labor_hours, estimated_labor_cost, estimated_equipment, estimated_subcontractor, estimated_total, recorded_by)
          values (${ctx.company.id}, ${projectId}, ${e.id}, ${r.id}, ${r.assemblyCode}, ${r.name}, ${unit}, ${r.inputs[r.snapshot.primaryInput] ?? null},
            ${t?.material ?? null}, ${t?.laborHours ?? null}, ${t?.labor ?? null}, ${t?.equipment ?? null}, ${t ? t.subcontractor + t.allowance + t.other : null}, ${t?.direct ?? null}, ${ctx.user.id})`;
      }
    });
    revalidatePath(`/app/projects/${projectId}`);
    return undefined;
  });
}

export async function saveActualAction(projectId: string, actualId: string | null, input: z.input<typeof ActualSchema>): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const d = ActualSchema.parse(input);
    const total = [d.actualMaterial, d.actualLaborCost, d.actualEquipment, d.actualSubcontractor].every((v) => v === null)
      ? null
      : (d.actualMaterial ?? 0) + (d.actualLaborCost ?? 0) + (d.actualEquipment ?? 0) + (d.actualSubcontractor ?? 0);
    await withTenant(ctx.user.id, async (tx) => {
      if (actualId) {
        const [row] = await tx`
          update historical_actual_costs set description = ${d.description}, unit = ${d.unit}, actual_quantity = ${d.actualQuantity}, actual_material = ${d.actualMaterial},
            actual_labor_hours = ${d.actualLaborHours}, actual_labor_cost = ${d.actualLaborCost}, actual_equipment = ${d.actualEquipment},
            actual_subcontractor = ${d.actualSubcontractor}, actual_total = ${total}, notes = ${d.notes ?? null}, recorded_by = ${ctx.user.id}
          where id = ${actualId} and company_id = ${ctx.company.id} returning id`;
        if (!row) throw new UserError("Row not found.");
      } else {
        await tx`
          insert into historical_actual_costs (company_id, project_id, description, unit, actual_quantity, actual_material, actual_labor_hours, actual_labor_cost,
            actual_equipment, actual_subcontractor, actual_total, notes, recorded_by)
          values (${ctx.company.id}, ${projectId}, ${d.description}, ${d.unit}, ${d.actualQuantity}, ${d.actualMaterial}, ${d.actualLaborHours}, ${d.actualLaborCost},
            ${d.actualEquipment}, ${d.actualSubcontractor}, ${total}, ${d.notes ?? null}, ${ctx.user.id})`;
      }
    });
    revalidatePath(`/app/projects/${projectId}`);
    return undefined;
  });
}

export async function uploadCostDocumentAction(projectId: string, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Choose a file.");
    const d = z
      .object({
        documentType: z.enum(["INVOICE", "RECEIPT", "PURCHASE_ORDER", "SUBCONTRACTOR_INVOICE", "QUOTE"]),
        vendor: opt(160),
        amount: z.coerce.number().nonnegative().optional(),
        documentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
        actualCostId: z.string().uuid().optional().or(z.literal("")),
      })
      .parse(Object.fromEntries([...form.entries()].filter(([k]) => k !== "file")));
    const stored = await storeFile({ companyId: ctx.company.id, purpose: "COST_DOCUMENT", fileName: file.name, declaredType: file.type, data: Buffer.from(await file.arrayBuffer()) });
    await withTenant(ctx.user.id, async (tx) => {
      const [p] = await tx`select 1 from projects where id = ${projectId} and company_id = ${ctx.company.id}`;
      if (!p) throw new UserError("Project not found.");
      const [f] = await tx<{ id: string }[]>`
        insert into uploaded_files (company_id, uploaded_by, bucket, storage_path, file_name, mime_type, size_bytes, purpose, project_id)
        values (${ctx.company.id}, ${ctx.user.id}, ${stored.bucket}, ${stored.storagePath}, ${stored.fileName}, ${stored.mimeType}, ${stored.sizeBytes}, 'COST_DOCUMENT', ${projectId}) returning id`;
      await tx`insert into uploaded_cost_documents (company_id, file_id, project_id, actual_cost_id, document_type, vendor, document_date, amount)
               values (${ctx.company.id}, ${f.id}, ${projectId}, ${d.actualCostId || null}, ${d.documentType}, ${d.vendor}, ${d.documentDate || null}, ${d.amount ?? null})`;
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "project", entityId: projectId, action: "document", summary: `Attached ${d.documentType.toLowerCase().replace(/_/g, " ")}${d.vendor ? ` from ${d.vendor}` : ""}` });
    });
    revalidatePath(`/app/projects/${projectId}`);
    return undefined;
  });
}
