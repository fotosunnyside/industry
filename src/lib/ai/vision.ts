import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { AI_MODEL, isAiEnabled } from "@/lib/config";
import { PhotoObservationSchema, type PhotoObservations } from "./schema";

export type AnalysisResult =
  | { status: "COMPLETE"; result: PhotoObservations; provider: "anthropic" }
  | { status: "UNAVAILABLE"; reason: string }
  | { status: "FAILED"; reason: string };

const PHOTO_SYSTEM = `You review jobsite photos for a construction estimator.
List POSSIBLE observations relevant to construction scope (existing materials, visible damage, access constraints).
Never estimate prices. Never state measurements unless a scale reference is clearly visible — instead add a caveat that measurements are required.
Every observation must be confirmed by the contractor, so phrase them as possibilities.
Use Industry catalog-style codes only if you are confident; otherwise null.`;

const PLAN_SYSTEM = `You review construction plan documents for an estimator.
Identify construction scopes and trades shown on the plans. Do NOT claim precise takeoff quantities unless a drawing scale and dimensions are explicitly readable; otherwise add a caveat that measurements must be taken.
Never estimate prices. Phrase findings as possible scopes for contractor confirmation.`;

export async function analyzeImages(images: { data: Buffer; mimeType: string }[], kind: "PHOTO" | "PLAN"): Promise<AnalysisResult> {
  if (!isAiEnabled()) {
    return {
      status: "UNAVAILABLE",
      reason: "Vision analysis is not configured (set ANTHROPIC_API_KEY). Files are saved to the project — describe what you see to build the scope.",
    };
  }
  try {
    const client = new Anthropic();
    const content: Anthropic.ContentBlockParam[] = [];
    for (const img of images.slice(0, 8)) {
      if (img.mimeType === "application/pdf") {
        content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: img.data.toString("base64") } });
      } else if (["image/png", "image/jpeg", "image/webp", "image/gif"].includes(img.mimeType)) {
        content.push({
          type: "image",
          source: { type: "base64", media_type: img.mimeType as "image/png" | "image/jpeg" | "image/webp" | "image/gif", data: img.data.toString("base64") },
        });
      }
    }
    if (content.length === 0) return { status: "FAILED", reason: "No supported images or PDFs to analyze." };
    content.push({ type: "text", text: kind === "PHOTO" ? "List possible observations from these jobsite photos." : "List possible construction scopes shown in these plans." });
    const response = await client.messages.parse(
      {
        model: AI_MODEL,
        max_tokens: 6000,
        output_config: { effort: "low", format: zodOutputFormat(PhotoObservationSchema) },
        system: kind === "PHOTO" ? PHOTO_SYSTEM : PLAN_SYSTEM,
        messages: [{ role: "user", content }],
      },
      { timeout: 90_000 },
    );
    if (response.stop_reason === "refusal" || !response.parsed_output) return { status: "FAILED", reason: "The AI provider did not return an analysis." };
    return { status: "COMPLETE", result: PhotoObservationSchema.parse(response.parsed_output), provider: "anthropic" };
  } catch (e) {
    return { status: "FAILED", reason: e instanceof Error ? e.message.slice(0, 200) : "Analysis failed" };
  }
}
