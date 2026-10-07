/**
 * Industry Price Intelligence — "Is my price right?"
 *
 * Reference ranges are derived ONLY from stored price observations. If the
 * stored observations do not cover enough of the estimate's cost, the result
 * is INSUFFICIENT_DATA — a range is never fabricated.
 */
import { percentile } from "./confidence";
import { sellingPriceForDirectCost, round2 } from "./pricing";
import type { CostType, PricingSettings } from "./types";

export interface RangeComponentInput {
  key: string;
  name: string;
  costType: CostType;
  quantity: number;
  currentDirectCost: number;
  /** Observed unit prices already converted to the component's unit. */
  observationPrices: number[];
}

export interface ReferenceRangeResult {
  status: "OK" | "INSUFFICIENT_DATA";
  lowSellingPrice: number | null;
  highSellingPrice: number | null;
  lowDirect: number | null;
  highDirect: number | null;
  coverage: number;
  componentsWithData: number;
  componentsConsidered: number;
  observationsUsed: number;
  message: string;
}

export function computeReferenceRange(
  components: RangeComponentInput[],
  settings: PricingSettings,
  opts: { minObservations?: number; minCoverage?: number } = {},
): ReferenceRangeResult {
  const minObs = opts.minObservations ?? 3;
  const minCoverage = opts.minCoverage ?? 0.8;
  const priced = components.filter((c) => c.costType !== "LABOR" && c.currentDirectCost > 0);
  const labor = components.filter((c) => c.costType === "LABOR").reduce((a, c) => a + c.currentDirectCost, 0);
  const total = priced.reduce((a, c) => a + c.currentDirectCost, 0);
  const covered = priced.filter((c) => c.observationPrices.length >= minObs);
  const coveredCost = covered.reduce((a, c) => a + c.currentDirectCost, 0);
  const coverage = total > 0 ? coveredCost / total : 0;
  const observationsUsed = covered.reduce((a, c) => a + c.observationPrices.length, 0);

  if (priced.length === 0 || coverage < minCoverage) {
    return {
      status: "INSUFFICIENT_DATA",
      lowSellingPrice: null,
      highSellingPrice: null,
      lowDirect: null,
      highDirect: null,
      coverage: round2(coverage * 100) / 100,
      componentsWithData: covered.length,
      componentsConsidered: priced.length,
      observationsUsed,
      message: "Not enough verified market data yet.",
    };
  }
  let low = labor;
  let high = labor;
  for (const c of priced) {
    if (c.observationPrices.length >= minObs) {
      low += c.quantity * percentile(c.observationPrices, 0.25);
      high += c.quantity * percentile(c.observationPrices, 0.75);
    } else {
      low += c.currentDirectCost;
      high += c.currentDirectCost;
    }
  }
  return {
    status: "OK",
    lowDirect: round2(low),
    highDirect: round2(high),
    lowSellingPrice: round2(sellingPriceForDirectCost(low, settings)),
    highSellingPrice: round2(sellingPriceForDirectCost(high, settings)),
    coverage: Math.round(coverage * 100) / 100,
    componentsWithData: covered.length,
    componentsConsidered: priced.length,
    observationsUsed,
    message: `Range based on the 25th–75th percentile of ${observationsUsed} stored observations covering ${Math.round(coverage * 100)}% of material, equipment and subcontractor cost. Labor uses your own rates.`,
  };
}
