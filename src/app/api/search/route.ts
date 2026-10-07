import { NextResponse, type NextRequest } from "next/server";
import { getCompanyContext } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { globalSearch } from "@/lib/data/search";

export async function GET(req: NextRequest) {
  const ctx = await getCompanyContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const q = req.nextUrl.searchParams.get("q") ?? "";
  const results = await withTenant(ctx.user.id, (tx) => globalSearch(tx, { companyId: ctx.company.id, userId: ctx.user.id, q, trades: ctx.company.trades }));
  return NextResponse.json({ results });
}
