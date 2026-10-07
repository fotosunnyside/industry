import { NextResponse, type NextRequest } from "next/server";
import { getCompanyContext } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { recordSearch, searchAssemblies } from "@/lib/data/search";

export async function GET(req: NextRequest) {
  const ctx = await getCompanyContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q") ?? "";
  const trade = sp.get("trade");
  const results = await withTenant(ctx.user.id, async (tx) => {
    const hits = await searchAssemblies(tx, { companyId: ctx.company.id, q, trade, trades: ctx.company.trades, limit: Number(sp.get("limit") ?? 20) });
    if (sp.get("record") !== "0") await recordSearch(tx, { companyId: ctx.company.id, userId: ctx.user.id, q, trade, context: "ASSEMBLY_PICKER", resultCount: hits.length });
    return hits;
  });
  return NextResponse.json({ results });
}
