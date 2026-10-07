import { NextResponse, type NextRequest } from "next/server";
import { withService } from "@/lib/db";
import { loadProposalDocument } from "@/lib/data/proposal-document";
import { renderProposalPdf } from "@/lib/pdf/proposal-pdf";

/** Public PDF — authorized solely by the unguessable proposal token. */
export async function GET(_req: NextRequest, { params }: RouteContext<"/proposal/[token]/pdf">) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const doc = await withService((tx) => loadProposalDocument(tx, { token }));
  if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const pdf = await renderProposalPdf(doc);
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${doc.number}.pdf"`, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  });
}
