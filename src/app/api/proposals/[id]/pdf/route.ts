import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { loadProposalDocument } from "@/lib/data/proposal-document";
import { renderProposalPdf } from "@/lib/pdf/proposal-pdf";

export async function GET(_req: NextRequest, { params }: RouteContext<"/api/proposals/[id]/pdf">) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const doc = await withTenant(user.id, (tx) => loadProposalDocument(tx, { id }));
  if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const pdf = await renderProposalPdf(doc);
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${doc.number}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
