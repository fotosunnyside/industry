/**
 * Price-selection engine.
 *
 * Chooses which stored price a component uses, following a configurable
 * preference order. Company data always outranks generic reference data:
 * a reference price can never silently replace a company cost.
 */
import { computeConfidence, SOURCE_RELIABILITY, type ObservationEvidence } from "./confidence";
import { convertUnitPrice } from "./units";
import { PRICE_TIERS, type PriceResolution, type PriceTier, type SourceType } from "./types";

export interface PriceCandidate {
  id: string;
  kind: "PROJECT_OVERRIDE" | "COMPANY_SAVED" | "OBSERVATION" | "REFERENCE_PRICE";
  price: number;
  unit: string;
  sourceType: SourceType;
  sourceName: string;
  /** Private to the company (company cost, its invoices, its supplier quotes). */
  companyOwned: boolean;
  observedAt: string;
  effectiveDate?: string | null;
  expirationDate?: string | null;
  verified: boolean;
  isDemo: boolean;
  postalCode?: string | null;
  regionId?: string | null;
  regionName?: string | null;
  sampleCount?: number | null;
}

export interface SelectionContext {
  now?: Date;
  postalCode?: string | null;
  regionId?: string | null;
  targetUnit: string;
  tierOrder?: PriceTier[];
  allowDemo?: boolean;
  /** Company supplier quotes older than this fall back to alternatives. */
  supplierMaxAgeDays?: number;
  /** Company actuals older than this fall back to alternatives. */
  actualMaxAgeDays?: number;
}

export interface RankedCandidate extends PriceCandidate {
  tier: PriceTier | null;
  convertedPrice: number | null;
  geography: "POSTAL" | "REGION" | "NATIONAL";
  score: number;
  excludedReason?: string;
}

export interface PriceSelection {
  selected: RankedCandidate | null;
  alternatives: RankedCandidate[];
  resolution: PriceResolution;
}

export const DEFAULT_TIER_ORDER: PriceTier[] = [...PRICE_TIERS];

export const TIER_LABEL: Record<PriceTier, string> = {
  PROJECT_OVERRIDE: "Project override",
  COMPANY_ACTUAL: "Company actual cost",
  COMPANY_SAVED: "Company saved cost",
  COMPANY_SUPPLIER_RECENT: "Recent company supplier data",
  VERIFIED_LOCAL: "Verified local observation",
  REGIONAL_REFERENCE: "Regional reference",
  NATIONAL_REFERENCE: "National reference",
  DEMO_FALLBACK: "Demo data",
};

const COMPANY_TIERS: PriceTier[] = ["PROJECT_OVERRIDE", "COMPANY_ACTUAL", "COMPANY_SAVED", "COMPANY_SUPPLIER_RECENT"];
const ACTUAL_TYPES: SourceType[] = ["INVOICE", "PURCHASE_ORDER", "COMPLETED_JOB_ACTUAL"];
const DAY = 86_400_000;

/**
 * Validates a custom tier order. Company tiers must all come before any
 * reference tier and DEMO must be last — otherwise generic data could
 * silently override what a company actually pays.
 */
export function validateTierOrder(order: PriceTier[]): string | null {
  if (new Set(order).size !== order.length) return "Tier order contains duplicates.";
  const missing = PRICE_TIERS.filter((t) => !order.includes(t));
  if (missing.length) return `Tier order is missing: ${missing.join(", ")}`;
  if (order[0] !== "PROJECT_OVERRIDE") return "Project overrides must always come first.";
  if (order[order.length - 1] !== "DEMO_FALLBACK") return "Demo data must always be the last fallback.";
  const lastCompany = Math.max(...COMPANY_TIERS.map((t) => order.indexOf(t)));
  const firstReference = Math.min(
    ...(["VERIFIED_LOCAL", "REGIONAL_REFERENCE", "NATIONAL_REFERENCE"] as PriceTier[]).map((t) => order.indexOf(t)),
  );
  if (lastCompany > firstReference) return "Company costs must rank above reference data.";
  return null;
}

function postalPrefix(p?: string | null): string | null {
  if (!p) return null;
  const clean = p.replace(/\s+/g, "").toUpperCase();
  return clean.length >= 3 ? clean.slice(0, 3) : clean;
}

export function classifyCandidate(c: PriceCandidate, ctx: SelectionContext): RankedCandidate {
  const now = ctx.now ?? new Date();
  const ageDays = (now.getTime() - new Date(c.observedAt).getTime()) / DAY;
  const geography: RankedCandidate["geography"] =
    ctx.postalCode && postalPrefix(c.postalCode) && postalPrefix(c.postalCode) === postalPrefix(ctx.postalCode)
      ? "POSTAL"
      : ctx.regionId && c.regionId && c.regionId === ctx.regionId
        ? "REGION"
        : "NATIONAL";
  const convertedPrice = convertUnitPrice(c.price, c.unit, ctx.targetUnit);
  const base: RankedCandidate = { ...c, tier: null, convertedPrice, geography, score: 0 };

  if (convertedPrice === null) return { ...base, excludedReason: `Priced per ${c.unit}; cannot convert to ${ctx.targetUnit}` };
  if (!(c.price > 0)) return { ...base, excludedReason: "Price is not a positive number" };
  if (c.expirationDate && new Date(c.expirationDate).getTime() < now.getTime())
    return { ...base, excludedReason: "Expired" };
  if (c.effectiveDate && new Date(c.effectiveDate).getTime() > now.getTime())
    return { ...base, excludedReason: "Not yet effective" };

  let tier: PriceTier | null = null;
  let excludedReason: string | undefined;
  if (c.kind === "PROJECT_OVERRIDE") tier = "PROJECT_OVERRIDE";
  else if (c.isDemo || c.sourceType === "DEMO") {
    tier = ctx.allowDemo === false ? null : "DEMO_FALLBACK";
    if (!tier) excludedReason = "Demo pricing disabled for this company";
  } else if (c.companyOwned) {
    if (ACTUAL_TYPES.includes(c.sourceType)) {
      if (ageDays <= (ctx.actualMaxAgeDays ?? 365)) tier = "COMPANY_ACTUAL";
      else excludedReason = `Company actual older than ${ctx.actualMaxAgeDays ?? 365} days`;
    } else if (c.kind === "COMPANY_SAVED" || c.sourceType === "COMPANY_ENTERED") tier = "COMPANY_SAVED";
    else if (ageDays <= (ctx.supplierMaxAgeDays ?? 180)) tier = "COMPANY_SUPPLIER_RECENT";
    else excludedReason = `Supplier data older than ${ctx.supplierMaxAgeDays ?? 180} days`;
  } else if (c.verified && geography === "POSTAL") tier = "VERIFIED_LOCAL";
  else if (geography === "REGION" || geography === "POSTAL") tier = "REGIONAL_REFERENCE";
  else tier = "NATIONAL_REFERENCE";

  const recency = ageDays <= 30 ? 1 : ageDays <= 90 ? 0.8 : ageDays <= 180 ? 0.6 : ageDays <= 365 ? 0.35 : 0.1;
  const geoScore = geography === "POSTAL" ? 1 : geography === "REGION" ? 0.7 : 0.4;
  const samples = Math.min(1, (c.sampleCount ?? 1) / 10);
  const score =
    recency * 0.35 +
    (c.verified ? 1 : 0) * 0.2 +
    geoScore * 0.15 +
    SOURCE_RELIABILITY[c.sourceType] * 0.2 +
    samples * 0.1;
  return { ...base, tier, score: Math.round(score * 1000) / 1000, excludedReason };
}

export function selectPrice(candidates: PriceCandidate[], ctx: SelectionContext): PriceSelection {
  const order = ctx.tierOrder && !validateTierOrder(ctx.tierOrder) ? ctx.tierOrder : DEFAULT_TIER_ORDER;
  const ranked = candidates.map((c) => classifyCandidate(c, ctx));
  const eligible = ranked.filter((r) => r.tier !== null && !r.excludedReason);
  eligible.sort((a, b) => {
    const t = order.indexOf(a.tier!) - order.indexOf(b.tier!);
    if (t !== 0) return t;
    if (b.score !== a.score) return b.score - a.score;
    return new Date(b.observedAt).getTime() - new Date(a.observedAt).getTime();
  });
  const selected = eligible[0] ?? null;
  const alternatives = ranked
    .filter((r) => r !== selected)
    .sort((a, b) => {
      const ta = a.tier ? order.indexOf(a.tier) : 99;
      const tb = b.tier ? order.indexOf(b.tier) : 99;
      return ta - tb || b.score - a.score;
    });

  const evidence: ObservationEvidence[] = ranked
    .filter((r) => r.kind !== "PROJECT_OVERRIDE" && r.convertedPrice !== null)
    .map((r) => ({
      price: r.convertedPrice!,
      sourceType: r.sourceType,
      observedAt: r.observedAt,
      verified: r.verified,
      isDemo: r.isDemo,
      geography: r.geography,
    }));
  const confidence = computeConfidence(evidence, ctx.now);

  const resolution: PriceResolution = selected
    ? {
        status: "RESOLVED",
        unitCost: selected.convertedPrice!,
        unit: ctx.targetUnit,
        tier: selected.tier!,
        sourceType: selected.sourceType,
        sourceName: selected.sourceName,
        observationId: selected.kind === "OBSERVATION" ? selected.id : null,
        observedAt: selected.observedAt,
        regionName: selected.regionName ?? null,
        isDemo: selected.isDemo || selected.sourceType === "DEMO",
        confidence: confidence.level,
        note: TIER_LABEL[selected.tier!],
      }
    : { status: "PRICE_REQUIRED", unit: ctx.targetUnit, note: "No usable price is stored for this item." };

  return { selected, alternatives, resolution };
}
