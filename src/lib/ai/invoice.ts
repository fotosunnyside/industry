import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { AI_MODEL, isAiEnabled } from "@/lib/config";
import { InvoiceExtractionSchema, type InvoiceExtraction } from "@/lib/invoices";

export type InvoiceExtractionResult =
  | { status: "COMPLETE"; result: InvoiceExtraction }
  | { status: "UNAVAILABLE"; reason: string }
  | { status: "FAILED"; reason: string };

const SYSTEM = `You transcribe supplier invoices and receipts for a construction contractor.
Copy what is printed. Never estimate, round or invent a value: if a field is not legible or not printed, return null.
Return one entry per purchased line item, in document order, with the description, SKU or item number, quantity, unit of measure, unit price and line total exactly as printed.
Exclude subtotal, tax, freight summary, deposits and payment lines. A delivery or fuel charge printed as its own line item may be included.
Dates as YYYY-MM-DD. Numbers without currency symbols or thousands separators.`;

/** Reads line items from an invoice PDF or photo. The contractor reviews every line before anything is saved. */
export async function extractInvoice(file: { data: Buffer; mimeType: string }): Promise<InvoiceExtractionResult> {
  if (!isAiEnabled()) {
    return { status: "UNAVAILABLE", reason: "Automatic reading isn't configured (set ANTHROPIC_API_KEY). Enter the lines below — it takes a minute and the vendor's wording is remembered for next time." };
  }
  const content: Anthropic.ContentBlockParam[] = [];
  if (file.mimeType === "application/pdf") {
    content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: file.data.toString("base64") } });
  } else if (["image/png", "image/jpeg", "image/webp"].includes(file.mimeType)) {
    content.push({ type: "image", source: { type: "base64", media_type: file.mimeType as "image/png" | "image/jpeg" | "image/webp", data: file.data.toString("base64") } });
  } else {
    return { status: "FAILED", reason: "Only PDFs and photos can be read automatically." };
  }
  content.push({ type: "text", text: "Transcribe this invoice." });
  try {
    const response = await new Anthropic().messages.parse(
      {
        model: AI_MODEL,
        max_tokens: 8000,
        output_config: { effort: "low", format: zodOutputFormat(InvoiceExtractionSchema) },
        system: SYSTEM,
        messages: [{ role: "user", content }],
      },
      { timeout: 90_000 },
    );
    if (response.stop_reason === "refusal" || !response.parsed_output) return { status: "FAILED", reason: "The invoice couldn't be read. Enter the lines below." };
    return { status: "COMPLETE", result: InvoiceExtractionSchema.parse(response.parsed_output) };
  } catch (e) {
    return { status: "FAILED", reason: `The invoice couldn't be read (${e instanceof Error ? e.message.slice(0, 120) : "error"}). Enter the lines below.` };
  }
}
