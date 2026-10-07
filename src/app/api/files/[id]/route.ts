import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";

/** Serves an uploaded file only to members of the owning company (RLS-enforced lookup). */
export async function GET(_req: NextRequest, { params }: RouteContext<"/api/files/[id]">) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [file] = await withTenant(user.id, (tx) => tx<{ bucket: string; storagePath: string; mimeType: string; fileName: string }[]>`
    select bucket, storage_path, mime_type, file_name from uploaded_files where id = ${id}`);
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const data = await readStoredFile(file);
  const inline = file.mimeType.startsWith("image/") && file.mimeType !== "image/svg+xml" || file.mimeType === "application/pdf";
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${file.fileName.replace(/"/g, "")}"`,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
