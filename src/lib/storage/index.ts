import "server-only";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { isSupabaseStorageEnabled } from "@/lib/config";

/**
 * File storage provider. Uses Supabase Storage (private bucket) when configured;
 * otherwise a local directory outside the web root (development fallback).
 * Files are never publicly addressable — they are served through authorized routes.
 */

export const BUCKET = process.env.SUPABASE_STORAGE_BUCKET ?? "industry-files";
const LOCAL_ROOT = path.join(process.cwd(), ".data", "uploads");

export const UPLOAD_RULES = {
  LOGO: { types: ["image/png", "image/jpeg", "image/webp", "image/svg+xml"], maxBytes: 2 * 1024 * 1024 },
  PHOTO: { types: ["image/png", "image/jpeg", "image/webp", "image/heic"], maxBytes: 15 * 1024 * 1024 },
  PLAN: { types: ["application/pdf", "image/png", "image/jpeg"], maxBytes: 30 * 1024 * 1024 },
  SCOPE: { types: ["application/pdf", "text/plain", "image/png", "image/jpeg"], maxBytes: 15 * 1024 * 1024 },
  COST_DOCUMENT: { types: ["application/pdf", "image/png", "image/jpeg", "image/webp"], maxBytes: 15 * 1024 * 1024 },
  INVOICE: { types: ["application/pdf", "image/png", "image/jpeg", "image/webp", "text/csv", "text/plain"], maxBytes: 15 * 1024 * 1024 },
  IMPORT: { types: ["text/csv", "application/json", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/plain", "application/vnd.ms-excel"], maxBytes: 25 * 1024 * 1024 },
  OTHER: { types: ["application/pdf", "image/png", "image/jpeg"], maxBytes: 10 * 1024 * 1024 },
} as const;
export type UploadPurpose = keyof typeof UPLOAD_RULES;

/** Checks magic bytes so a renamed executable can't pose as an image/PDF. */
export function sniffMime(buf: Buffer, declared: string): string | null {
  const head = buf.subarray(0, 12);
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return "image/png";
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image/jpeg";
  if (head.toString("ascii", 0, 4) === "RIFF" && head.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (head.toString("ascii", 0, 5) === "%PDF-") return "application/pdf";
  if (head.toString("ascii", 4, 12).startsWith("ftyphei")) return "image/heic";
  if (head[0] === 0x50 && head[1] === 0x4b) return declared.includes("spreadsheet") || declared.includes("excel") ? declared : "application/zip";
  // Text formats: reject binary content.
  if (["text/csv", "text/plain", "application/json", "image/svg+xml"].includes(declared)) {
    const sample = buf.subarray(0, 4096);
    if (sample.includes(0)) return null;
    if (declared === "image/svg+xml" && /<script|on\w+=/i.test(sample.toString("utf8"))) return null;
    return declared;
  }
  return null;
}

export function safeFileName(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80) || "file";
}

function supabaseAdmin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
}

export interface StoredObject {
  bucket: string;
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  fileName: string;
}

export async function storeFile(args: { companyId: string | null; purpose: UploadPurpose; fileName: string; declaredType: string; data: Buffer }): Promise<StoredObject> {
  const rules = UPLOAD_RULES[args.purpose];
  if (args.data.length === 0) throw new Error("The file is empty.");
  if (args.data.length > rules.maxBytes) throw new Error(`File is too large (max ${Math.round(rules.maxBytes / 1024 / 1024)} MB).`);
  const declared = args.declaredType || "application/octet-stream";
  const sniffed = sniffMime(args.data, declared);
  if (!sniffed || !(rules.types as readonly string[]).includes(sniffed)) {
    throw new Error(`Unsupported file type. Allowed: ${rules.types.map((t) => t.split("/")[1]).join(", ")}.`);
  }
  const storagePath = `${args.companyId ?? "industry"}/${args.purpose.toLowerCase()}/${randomUUID()}-${safeFileName(args.fileName)}`;
  if (isSupabaseStorageEnabled()) {
    const { error } = await supabaseAdmin().storage.from(BUCKET).upload(storagePath, args.data, { contentType: sniffed, upsert: false });
    if (error) throw new Error(`Upload failed: ${error.message}`);
    return { bucket: BUCKET, storagePath, mimeType: sniffed, sizeBytes: args.data.length, fileName: args.fileName.slice(0, 200) };
  }
  const full = path.join(LOCAL_ROOT, storagePath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, args.data);
  return { bucket: "local", storagePath, mimeType: sniffed, sizeBytes: args.data.length, fileName: args.fileName.slice(0, 200) };
}

export async function readStoredFile(obj: { bucket: string; storagePath: string }): Promise<Buffer> {
  if (obj.bucket !== "local") {
    const { data, error } = await supabaseAdmin().storage.from(obj.bucket).download(obj.storagePath);
    if (error || !data) throw new Error("File not available");
    return Buffer.from(await data.arrayBuffer());
  }
  const full = path.resolve(LOCAL_ROOT, obj.storagePath);
  if (!full.startsWith(LOCAL_ROOT)) throw new Error("Invalid path");
  return fs.readFile(full);
}

export async function deleteStoredFile(obj: { bucket: string; storagePath: string }): Promise<void> {
  if (obj.bucket !== "local") {
    await supabaseAdmin().storage.from(obj.bucket).remove([obj.storagePath]);
    return;
  }
  const full = path.resolve(LOCAL_ROOT, obj.storagePath);
  if (full.startsWith(LOCAL_ROOT)) await fs.rm(full, { force: true });
}
