import { NextResponse, type NextRequest } from "next/server";
import { getCompanyContext, getCurrentUser } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { recordSearch, searchItems } from "@/lib/data/search";

const NO_COMPANY = "00000000-0000-0000-0000-000000000000";

export async function GET(req: NextRequest) {
  const ctx = await getCompanyContext();
  // Industry admins without a company search the shared catalog only (used by the admin assembly builder).
  const user = ctx?.user ?? (await getCurrentUser());
  if (!user || (!ctx && !user.isPlatformAdmin)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const companyId = ctx?.company.id ?? NO_COMPANY;
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q") ?? "";
  const results = await withTenant(user.id, async (tx) => {
    const hits = await searchItems(tx, { companyId, q, trade: sp.get("trade"), costType: sp.get("costType"), limit: Number(sp.get("limit") ?? 25) });
    if (ctx && sp.get("record") !== "0") await recordSearch(tx, { companyId, userId: user.id, q, context: "ITEM_PICKER", resultCount: hits.length });
    return hits;
  });
  return NextResponse.json({ results });
}
