"use server";

import { z } from "zod";
import { withTenant } from "@/lib/db";
import { requireEditor } from "@/lib/auth/context";
import { storeFile, type UploadPurpose } from "@/lib/storage";
import { analyzeImages, type AnalysisResult } from "@/lib/ai/vision";
import { run, UserError, type ActionResult } from "./helpers";

export interface UploadedFileInfo {
  id: string;
  name: string;
  mimeType: string;
  purpose: UploadPurpose;
}

/**
 * Uploads jobsite photos, plans or scope documents and (when vision is configured
 * and the plan includes it) asks for POSSIBLE scope observations. Nothing is added
 * to an estimate without contractor confirmation.
 */
export async function uploadScopeFilesAction(form: FormData): Promise<ActionResult<{ files: UploadedFileInfo[]; analysis: AnalysisResult | null; text: string | null }>> {
  return run(async () => {
    const ctx = await requireEditor();
    const purpose = z.enum(["PHOTO", "PLAN", "SCOPE"]).parse(form.get("purpose"));
    const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    if (files.length === 0) throw new UserError("Choose at least one file.");
    if (files.length > 10) throw new UserError("Upload up to 10 files at a time.");
    const saved: (UploadedFileInfo & { data: Buffer })[] = [];
    let text: string | null = null;
    for (const f of files) {
      const data = Buffer.from(await f.arrayBuffer());
      const stored = await storeFile({ companyId: ctx.company.id, purpose, fileName: f.name, declaredType: f.type, data });
      const id = await withTenant(ctx.user.id, async (tx) => {
        const [row] = await tx<{ id: string }[]>`
          insert into uploaded_files (company_id, uploaded_by, bucket, storage_path, file_name, mime_type, size_bytes, purpose, analysis_status)
          values (${ctx.company.id}, ${ctx.user.id}, ${stored.bucket}, ${stored.storagePath}, ${stored.fileName}, ${stored.mimeType}, ${stored.sizeBytes}, ${purpose}, 'PENDING')
          returning id`;
        return row.id;
      });
      if (stored.mimeType === "text/plain") text = (text ? `${text}\n` : "") + data.toString("utf8").slice(0, 4000);
      saved.push({ id, name: stored.fileName, mimeType: stored.mimeType, purpose, data });
    }
    const visual = saved.filter((s) => s.mimeType !== "text/plain");
    let analysis: AnalysisResult | null = null;
    if (visual.length) {
      if (purpose !== "PHOTO" && !ctx.can.planAnalysis) {
        analysis = { status: "UNAVAILABLE", reason: "Plan & document analysis is included in Pro. Your files are saved to the project." };
      } else {
        analysis = await analyzeImages(visual.map((v) => ({ data: v.data, mimeType: v.mimeType })), purpose === "PHOTO" ? "PHOTO" : "PLAN");
      }
      const status = analysis.status === "COMPLETE" ? "COMPLETE" : analysis.status === "UNAVAILABLE" ? "UNAVAILABLE" : "FAILED";
      await withTenant(ctx.user.id, (tx) => tx`update uploaded_files set analysis_status = ${status}, analysis = ${tx.json(analysis as unknown as Parameters<typeof tx.json>[0])}
        where id = any(${visual.map((v) => v.id)}) and company_id = ${ctx.company.id}`);
    }
    return { files: saved.map((f) => ({ ...f, data: undefined })), analysis, text };
  });
}
