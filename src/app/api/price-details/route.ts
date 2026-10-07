import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCompanyContext } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { pricingContextFor } from "@/lib/data/estimates";
import { loadPriceCandidates, selectFor } from "@/lib/data/pricing";
import { computeConfidence, TIER_LABEL } from "@/lib/engine";

/** Cost Details: every stored price candidate for an item, how it ranks, and which one is selected. */
export async function GET(req: NextRequest) {
  const ctx = await getCompanyContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const parsed = z.object({ item: z.string().uuid(), unit: z.string().min(1).max(12), project: z.string().uuid().optional() }).safeParse({
    item: sp.get("item"),
    unit: sp.get("unit"),
    project: sp.get("project") ?? undefined,
  });
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { item, unit, project } = parsed.data;
  const data = await withTenant(ctx.user.id, async (tx) => {
    const pricing = pricingContextFor(ctx.company.id, ctx.settings, ctx.company, project ?? null);
    const candidates = await loadPriceCandidates(tx, [item], pricing);
    const sel = selectFor(candidates.get(item), unit, pricing);
    const [info] = await tx<{ name: string; itemCode: string; defaultUnit: string }[]>`select name, item_code, default_unit from cost_items where id = ${item}`;
    const conf = computeConfidence(
      [...(sel.selected ? [sel.selected] : []), ...sel.alternatives]
        .filter((c) => c.kind !== "PROJECT_OVERRIDE" && c.convertedPrice !== null)
        .map((c) => ({ price: c.convertedPrice!, sourceType: c.sourceType, observedAt: c.observedAt, verified: c.verified, isDemo: c.isDemo, geography: c.geography })),
    );
    return {
      item: info ?? null,
      unit,
      selected: sel.selected ? { ...sel.selected, tierLabel: sel.selected.tier ? TIER_LABEL[sel.selected.tier] : null } : null,
      alternatives: sel.alternatives.map((a) => ({ ...a, tierLabel: a.tier ? TIER_LABEL[a.tier] : null })),
      confidence: conf,
    };
  });
  return NextResponse.json(data);
}
