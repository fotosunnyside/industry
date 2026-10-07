import { NextResponse, type NextRequest } from "next/server";
import { getCompanyContext } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { recordSearch, searchItems } from "@/lib/data/search";

export async function GET(req: NextRequest) {
  const ctx = await getCompanyContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q") ?? "";
  const results = await withTenant(ctx.user.id, async (tx) => {
    const hits = await searchItems(tx, { companyId: ctx.company.id, q, trade: sp.get("trade"), costType: sp.get("costType"), limit: Number(sp.get("limit") ?? 25) });
    if (sp.get("record") !== "0") await recordSearch(tx, { companyId: ctx.company.id, userId: ctx.user.id, q, context: "ITEM_PICKER", resultCount: hits.length });
    return hits;
  });
  return NextResponse.json({ results });
}
