import "server-only";
import type { Tx } from "@/lib/db";
import { cleanLine, lineIssues, normalizeKey, type DraftLine } from "@/lib/invoices";

export interface LineMatch {
  costItemId: string;
  name: string;
  method: "VENDOR_MAPPING" | "SKU" | "EXACT" | "FUZZY";
  score: number;
}

/**
 * Suggests the catalog item for an invoice line, best evidence first:
 * this company's remembered vendor wording → SKU / part number → exact name or alias → fuzzy name.
 * Suggestions are never applied without the contractor confirming the line.
 */
export async function matchLine(tx: Tx, companyId: string, vendor: string | null, line: Pick<DraftLine, "description" | "sku">): Promise<LineMatch | null> {
  const descKey = normalizeKey(line.description);
  if (!descKey) return null;
  const [mapped] = await tx<{ costItemId: string; name: string }[]>`
    select m.cost_item_id, i.name from company_item_mappings m join cost_items i on i.id = m.cost_item_id
    where m.company_id = ${companyId} and m.description_key = ${descKey} and m.vendor_key in (${normalizeKey(vendor)}, '')
    order by (m.vendor_key = ${normalizeKey(vendor)}) desc, m.uses desc limit 1`;
  if (mapped) return { ...mapped, method: "VENDOR_MAPPING", score: 1 };
  const visible = tx`(i.company_id is null or i.company_id = ${companyId}) and i.status <> 'DEPRECATED'`;
  if (line.sku) {
    const [bySku] = await tx<{ costItemId: string; name: string }[]>`
      select i.id as cost_item_id, i.name from cost_items i
      where ${visible} and (upper(i.sku) = upper(${line.sku}) or upper(i.manufacturer_part_number) = upper(${line.sku}) or upper(i.upc) = upper(${line.sku}))
      order by (i.company_id is not null) desc limit 1`;
    if (bySku) return { ...bySku, method: "SKU", score: 1 };
  }
  const [exact] = await tx<{ costItemId: string; name: string }[]>`
    select i.id as cost_item_id, i.name from cost_items i
    where ${visible} and (lower(i.name) = lower(${line.description})
      or exists (select 1 from cost_item_aliases a where a.cost_item_id = i.id and lower(a.alias) = lower(${line.description})))
    order by (i.company_id is not null) desc limit 1`;
  if (exact) return { ...exact, method: "EXACT", score: 1 };
  const [fuzzy] = await tx<{ costItemId: string; name: string; score: number }[]>`
    select i.id as cost_item_id, i.name,
      greatest(similarity(i.name, ${line.description}), word_similarity(i.name, ${line.description}),
        coalesce((select max(similarity(a.alias, ${line.description})) from cost_item_aliases a where a.cost_item_id = i.id), 0)) as score
    from cost_items i where ${visible} and (i.name % ${line.description} or i.name <% ${line.description}
      or exists (select 1 from cost_item_aliases a where a.cost_item_id = i.id and a.alias % ${line.description}))
    order by score desc limit 1`;
  if (fuzzy && fuzzy.score >= 0.3) return { costItemId: fuzzy.costItemId, name: fuzzy.name, method: "FUZZY", score: Math.round(fuzzy.score * 1000) / 1000 };
  return null;
}

/** Inserts extracted lines with suggested matches. */
export async function insertExtractedLines(tx: Tx, invoice: { id: string; companyId: string; vendor: string | null }, lines: DraftLine[]): Promise<number> {
  let n = 0;
  for (const raw of lines.slice(0, 300)) {
    const l = cleanLine(raw);
    if (!l.description) continue;
    const m = await matchLine(tx, invoice.companyId, invoice.vendor, l);
    n++;
    await tx`insert into invoice_lines (invoice_id, company_id, line_no, description, sku, quantity, unit, unit_price, extended, cost_item_id, match_method, match_score, decision)
      values (${invoice.id}, ${invoice.companyId}, ${n}, ${l.description}, ${l.sku}, ${l.quantity}, ${l.unit}, ${l.unitPrice}, ${l.extended},
        ${m?.costItemId ?? null}, ${m?.method ?? null}, ${m?.score ?? null}, ${m && m.method !== "FUZZY" ? "USE" : "PENDING"})`;
  }
  return n;
}

export interface InvoiceView {
  id: string;
  documentType: string;
  vendor: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  subtotal: number | null;
  tax: number | null;
  total: number | null;
  status: string;
  extractionStatus: string;
  extractionNotes: string | null;
  projectId: string | null;
  file: { id: string; fileName: string; mimeType: string } | null;
  confirmedAt: Date | null;
  lines: {
    id: string;
    lineNo: number;
    description: string;
    sku: string | null;
    quantity: number | null;
    unit: string | null;
    unitPrice: number | null;
    extended: number | null;
    costItemId: string | null;
    costItemName: string | null;
    costItemCode: string | null;
    costItemUnit: string | null;
    isCompanyItem: boolean;
    matchMethod: string | null;
    matchScore: number | null;
    decision: string;
    updateSavedCost: boolean;
    issues: string[];
  }[];
}

export async function loadInvoice(tx: Tx, companyId: string, id: string): Promise<InvoiceView | null> {
  const [inv] = await tx<(Omit<InvoiceView, "lines" | "file"> & { fileId: string | null; fileName: string | null; mimeType: string | null })[]>`
    select i.id, i.document_type, i.vendor, i.invoice_number, i.invoice_date, i.subtotal, i.tax, i.total, i.status, i.extraction_status, i.extraction_notes,
      i.project_id, i.confirmed_at, f.id as file_id, f.file_name, f.mime_type
    from invoices i left join uploaded_files f on f.id = i.file_id where i.id = ${id} and i.company_id = ${companyId}`;
  if (!inv) return null;
  const lines = await tx<Omit<InvoiceView["lines"][number], "issues">[]>`
    select l.id, l.line_no, l.description, l.sku, l.quantity, l.unit, l.unit_price, l.extended, l.cost_item_id, c.name as cost_item_name, c.item_code as cost_item_code,
      c.default_unit as cost_item_unit, (c.company_id is not null) as is_company_item, l.match_method, l.match_score, l.decision, l.update_saved_cost
    from invoice_lines l left join cost_items c on c.id = l.cost_item_id where l.invoice_id = ${id} order by l.line_no`;
  const { fileId, fileName, mimeType, ...rest } = inv;
  return {
    ...rest,
    file: fileId ? { id: fileId, fileName: fileName!, mimeType: mimeType! } : null,
    lines: lines.map((l) => ({ ...l, issues: lineIssues(l) })),
  };
}
