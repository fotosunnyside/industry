"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant, type Tx } from "@/lib/db";
import { requireEditor } from "@/lib/auth/context";
import { storeFile } from "@/lib/storage";
import { extractInvoice } from "@/lib/ai/invoice";
import { insertExtractedLines } from "@/lib/data/invoices";
import { logActivity } from "@/lib/data/estimates";
import { lineIssues, normalizeKey, parseInvoiceCsv, type DraftLine } from "@/lib/invoices";
import { normalizeUnit } from "@/lib/engine";
import { run, UserError, type ActionResult } from "./helpers";

const uuid = z.string().uuid();
const DocType = z.enum(["INVOICE", "RECEIPT", "PURCHASE_ORDER", "QUOTE"]);

/** Upload an invoice / receipt / PO / quote. CSVs are parsed; PDFs and photos are read by AI when configured. */
export async function uploadInvoiceAction(form: FormData): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const ctx = await requireEditor();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Choose a PDF, photo or CSV of the invoice.");
    const documentType = DocType.parse(form.get("documentType") ?? "INVOICE");
    const projectId = z.string().uuid().optional().or(z.literal("")).parse(form.get("projectId") ?? "") || null;
    const data = Buffer.from(await file.arrayBuffer());
    const isCsv = /\.csv$/i.test(file.name);
    let stored;
    try {
      stored = await storeFile({ companyId: ctx.company.id, purpose: "INVOICE", fileName: file.name, declaredType: isCsv ? "text/csv" : file.type, data });
    } catch (e) {
      throw new UserError(e instanceof Error ? e.message : "Upload failed.");
    }

    // Read the document before opening the transaction (AI calls can take a while).
    let lines: DraftLine[] = [];
    let header: { vendor: string | null; invoiceNumber: string | null; invoiceDate: string | null; subtotal: number | null; tax: number | null; total: number | null } = { vendor: null, invoiceNumber: null, invoiceDate: null, subtotal: null, tax: null, total: null };
    let status: "COMPLETE" | "UNAVAILABLE" | "FAILED" = "COMPLETE";
    let notes: string | null = null;
    if (isCsv) {
      try {
        lines = parseInvoiceCsv(data.toString("utf8"));
        notes = `${lines.length} lines read from the CSV.`;
      } catch (e) {
        status = "FAILED";
        notes = e instanceof Error ? e.message : "Couldn't read the CSV.";
      }
    } else {
      const r = await extractInvoice({ data, mimeType: stored.mimeType });
      if (r.status === "COMPLETE") {
        const { lines: l, ...h } = r.result;
        lines = l;
        header = { ...h, invoiceDate: h.invoiceDate && /^\d{4}-\d{2}-\d{2}$/.test(h.invoiceDate) ? h.invoiceDate : null };
        notes = `${l.length} lines read automatically. Check each one against the document before confirming.`;
      } else {
        status = r.status;
        notes = r.reason;
      }
    }

    const id = await withTenant(ctx.user.id, async (tx) => {
      if (projectId) {
        const [p] = await tx`select 1 from projects where id = ${projectId} and company_id = ${ctx.company.id}`;
        if (!p) throw new UserError("Project not found.");
      }
      const [f] = await tx<{ id: string }[]>`
        insert into uploaded_files (company_id, uploaded_by, bucket, storage_path, file_name, mime_type, size_bytes, purpose, project_id)
        values (${ctx.company.id}, ${ctx.user.id}, ${stored.bucket}, ${stored.storagePath}, ${stored.fileName}, ${stored.mimeType}, ${stored.sizeBytes}, 'INVOICE', ${projectId}) returning id`;
      const [inv] = await tx<{ id: string }[]>`
        insert into invoices (company_id, file_id, project_id, document_type, vendor, invoice_number, invoice_date, subtotal, tax, total, extraction_status, extraction_notes, created_by)
        values (${ctx.company.id}, ${f.id}, ${projectId}, ${documentType}, ${header.vendor?.slice(0, 160) ?? null}, ${header.invoiceNumber?.slice(0, 80) ?? null}, ${header.invoiceDate},
          ${header.subtotal}, ${header.tax}, ${header.total}, ${status}, ${notes}, ${ctx.user.id}) returning id`;
      await insertExtractedLines(tx, { id: inv.id, companyId: ctx.company.id, vendor: header.vendor }, lines);
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "invoice", entityId: inv.id, action: "uploaded", summary: `Uploaded ${documentType.toLowerCase().replace("_", " ")} ${file.name}` });
      return inv.id;
    });
    revalidatePath("/app/invoices");
    return { id };
  });
}

/** Starts an invoice without a file (or for typing in a paper receipt). */
export async function createManualInvoiceAction(): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const ctx = await requireEditor();
    const id = await withTenant(ctx.user.id, async (tx) => {
      const [inv] = await tx<{ id: string }[]>`
        insert into invoices (company_id, document_type, extraction_status, created_by) values (${ctx.company.id}, 'RECEIPT', 'NONE', ${ctx.user.id}) returning id`;
      return inv.id;
    });
    revalidatePath("/app/invoices");
    return { id };
  });
}

const money = z.number().finite().nullable();
const HeaderSchema = z.object({
  documentType: DocType,
  vendor: z.string().trim().max(160).nullable(),
  invoiceNumber: z.string().trim().max(80).nullable(),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  subtotal: money,
  tax: money,
  total: money,
});
const LineSchema = z.object({
  description: z.string().trim().max(500),
  sku: z.string().trim().max(80).nullable(),
  quantity: z.number().finite().nullable(),
  unit: z.string().trim().max(12).nullable(),
  unitPrice: z.number().finite().min(0).max(10_000_000).nullable(),
  extended: z.number().finite().nullable(),
  costItemId: z.string().uuid().nullable(),
  matchMethod: z.enum(["VENDOR_MAPPING", "SKU", "EXACT", "FUZZY", "MANUAL", "NEW_ITEM"]).nullable(),
  matchScore: z.number().nullable(),
  decision: z.enum(["PENDING", "USE", "SKIP"]),
  newItem: z.boolean().optional(),
  updateSavedCost: z.boolean(),
});
export type InvoiceLineInput = z.input<typeof LineSchema>;
export type InvoiceHeaderInput = z.input<typeof HeaderSchema>;

async function saveDraft(tx: Tx, companyId: string, id: string, header: z.infer<typeof HeaderSchema>, lines: z.infer<typeof LineSchema>[]) {
  const [inv] = await tx<{ status: string }[]>`select status from invoices where id = ${id} and company_id = ${companyId} for update`;
  if (!inv) throw new UserError("Invoice not found.");
  if (inv.status === "CONFIRMED") throw new UserError("This invoice is already confirmed. Its prices are part of your price history.");
  await tx`update invoices set document_type = ${header.documentType}, vendor = ${header.vendor || null}, invoice_number = ${header.invoiceNumber || null},
    invoice_date = ${header.invoiceDate}, subtotal = ${header.subtotal}, tax = ${header.tax}, total = ${header.total} where id = ${id}`;
  await tx`delete from invoice_lines where invoice_id = ${id}`;
  let n = 0;
  for (const l of lines) {
    if (!l.description) continue;
    n++;
    await tx`insert into invoice_lines (invoice_id, company_id, line_no, description, sku, quantity, unit, unit_price, extended, cost_item_id, match_method, match_score, decision, update_saved_cost)
      values (${id}, ${companyId}, ${n}, ${l.description}, ${l.sku || null}, ${l.quantity}, ${l.unit ? normalizeUnit(l.unit) : null}, ${l.unitPrice}, ${l.extended},
        ${l.costItemId}, ${l.costItemId ? l.matchMethod ?? "MANUAL" : l.newItem ? "NEW_ITEM" : null}, ${l.matchScore}, ${l.decision}, ${l.updateSavedCost})`;
  }
}

export async function saveInvoiceAction(id: string, header: InvoiceHeaderInput, lines: InvoiceLineInput[]): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const h = HeaderSchema.parse(header);
    const ls = z.array(LineSchema).max(300).parse(lines);
    await withTenant(ctx.user.id, (tx) => saveDraft(tx, ctx.company.id, uuid.parse(id), h, ls));
    revalidatePath(`/app/invoices/${id}`);
    return undefined;
  });
}

/**
 * Confirms an invoice. Each line marked "Use" becomes one of the company's own price
 * observations (source INVOICE, dated on the invoice), which the price engine ranks as
 * "Company actual cost". The vendor's wording is remembered for next time.
 */
export async function confirmInvoiceAction(id: string, header: InvoiceHeaderInput, lines: InvoiceLineInput[]): Promise<ActionResult<{ recorded: number; savedCosts: number; newItems: number }>> {
  return run(async () => {
    const ctx = await requireEditor();
    const h = HeaderSchema.parse(header);
    const ls = z.array(LineSchema).max(300).parse(lines);
    if (!h.vendor) throw new UserError("Add the vendor name before confirming.");
    if (!h.invoiceDate) throw new UserError("Add the invoice date before confirming — prices are dated by it.");
    if (new Date(h.invoiceDate).getTime() > Date.now() + 86_400_000) throw new UserError("The invoice date is in the future.");
    const use = ls.filter((l) => l.decision === "USE");
    if (use.length === 0) throw new UserError("Mark at least one line as Use, or delete this draft.");
    for (const [i, l] of use.entries()) {
      const blocking = lineIssues(l).filter((x) => /No unit price|No quantity|No unit of measure|Negative price|No description/.test(x));
      if (blocking.length) throw new UserError(`Line ${i + 1} (“${l.description.slice(0, 40)}”): ${blocking[0]} Fix it or mark the line Skip.`);
      if (!l.costItemId && !l.newItem) throw new UserError(`Line ${i + 1} (“${l.description.slice(0, 40)}”) isn't matched to a catalog item. Pick one, add it as a new item, or mark it Skip.`);
    }
    const vendorKey = normalizeKey(h.vendor);
    const result = await withTenant(ctx.user.id, async (tx) => {
      await saveDraft(tx, ctx.company.id, uuid.parse(id), h, ls);
      const saved = await tx<{ id: string; lineNo: number; description: string; sku: string | null; quantity: number; unit: string; unitPrice: number; costItemId: string | null; matchMethod: string | null; updateSavedCost: boolean }[]>`
        select id, line_no, description, sku, quantity, unit, unit_price, cost_item_id, match_method, update_saved_cost
        from invoice_lines where invoice_id = ${id} and decision = 'USE' order by line_no`;
      let recorded = 0;
      let savedCosts = 0;
      let newItems = 0;
      for (const l of saved) {
        let itemId = l.costItemId;
        if (!itemId) {
          // New company item named the way the vendor names it.
          const [row] = await tx<{ id: string }[]>`
            insert into cost_items (company_id, item_code, name, cost_type, default_unit, sku, created_by)
            values (${ctx.company.id}, ${`CO-${Date.now().toString(36).toUpperCase()}${l.lineNo}`}, ${l.description.slice(0, 200)}, 'MATERIAL', ${l.unit}, ${l.sku}, ${ctx.user.id})
            returning id`;
          itemId = row.id;
          newItems++;
          await tx`update invoice_lines set cost_item_id = ${itemId} where id = ${l.id}`;
        }
        const [obs] = await tx<{ id: string }[]>`
          insert into pricing_observations (cost_item_id, company_id, source_type, price, unit, postal_code, region_id, observed_at, verification_status, sample_count, metadata, created_by)
          values (${itemId}, ${ctx.company.id}, 'INVOICE', ${l.unitPrice}, ${l.unit}, ${ctx.company.postalCode}, ${ctx.company.regionId}, ${new Date(`${h.invoiceDate}T12:00:00Z`)},
            'VERIFIED', 1, ${tx.json({ invoiceId: id, invoiceLineId: l.id, vendor: h.vendor, documentType: h.documentType, quantity: l.quantity })}, ${ctx.user.id})
          returning id`;
        await tx`update invoice_lines set observation_id = ${obs.id} where id = ${l.id}`;
        recorded++;
        await tx`insert into company_item_mappings (company_id, vendor_key, description_key, cost_item_id)
          values (${ctx.company.id}, ${vendorKey}, ${normalizeKey(l.description)}, ${itemId})
          on conflict (company_id, vendor_key, description_key) do update set cost_item_id = excluded.cost_item_id, uses = company_item_mappings.uses + 1, updated_at = now()`;
        if (l.updateSavedCost || !l.costItemId) {
          await tx`insert into company_cost_items (company_id, cost_item_id, unit_cost, unit, vendor, vendor_sku, notes, updated_by)
            values (${ctx.company.id}, ${itemId}, ${l.unitPrice}, ${l.unit}, ${h.vendor}, ${l.sku}, ${`From ${h.vendor} ${h.documentType.toLowerCase()} ${h.invoiceNumber ?? ""} dated ${h.invoiceDate}`.trim()}, ${ctx.user.id})
            on conflict (company_id, cost_item_id) do update set unit_cost = excluded.unit_cost, unit = excluded.unit, vendor = excluded.vendor,
              vendor_sku = coalesce(excluded.vendor_sku, company_cost_items.vendor_sku), notes = excluded.notes, updated_by = excluded.updated_by, updated_at = now()`;
          savedCosts++;
        }
      }
      await tx`update invoices set status = 'CONFIRMED', confirmed_by = ${ctx.user.id}, confirmed_at = now() where id = ${id}`;
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "invoice", entityId: id, action: "confirmed", summary: `Recorded ${recorded} prices from ${h.vendor}` });
      return { recorded, savedCosts, newItems };
    });
    revalidatePath("/app/invoices");
    revalidatePath(`/app/invoices/${id}`);
    revalidatePath("/app/catalog");
    return result;
  });
}

export async function deleteInvoiceAction(id: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    await withTenant(ctx.user.id, async (tx) => {
      const [inv] = await tx<{ status: string }[]>`select status from invoices where id = ${uuid.parse(id)} and company_id = ${ctx.company.id}`;
      if (!inv) throw new UserError("Invoice not found.");
      if (inv.status === "CONFIRMED") throw new UserError("Confirmed invoices are part of your price history and can't be deleted.");
      await tx`delete from invoices where id = ${id}`;
    });
    revalidatePath("/app/invoices");
    return undefined;
  });
}
