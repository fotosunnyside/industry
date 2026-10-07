/**
 * Cost → selling-price math.
 *
 *   DIRECT COST
 *   + OVERHEAD            (overhead % × direct cost)
 *   = COST (fully burdened)
 *   + PROFIT              (markup: cost × m   |   margin: cost / (1 − g) − cost)
 *   = SELLING PRICE
 *   + TAX                 (on selling price, or on materials, or none)
 *   = CUSTOMER PRICE
 *
 * Markup and gross margin are different: on $10,000 of cost, a 20% markup
 * sells for $12,000 while a 20% gross margin sells for $12,500.
 */
import {
  type CostBreakdown,
  type EstimateTotals,
  type PricingSettings,
  emptyBreakdown,
  addBreakdown,
} from "./types";

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function priceFromMarkup(cost: number, markupPercent: number): number {
  if (markupPercent < 0) throw new RangeError("Markup cannot be negative");
  return cost * (1 + markupPercent / 100);
}

export function priceFromMargin(cost: number, marginPercent: number): number {
  if (marginPercent < 0 || marginPercent >= 100) throw new RangeError("Gross margin must be between 0% and 99.99%");
  return cost / (1 - marginPercent / 100);
}

export function markupToMargin(markupPercent: number): number {
  return (markupPercent / (100 + markupPercent)) * 100;
}

export function marginToMarkup(marginPercent: number): number {
  if (marginPercent >= 100) return Infinity;
  return (marginPercent / (100 - marginPercent)) * 100;
}

/** Selling price (before tax) for a given direct cost. Used per line and for the estimate. */
export function sellingPriceForDirectCost(direct: number, s: PricingSettings): number {
  const cost = direct * (1 + s.overheadPercent / 100);
  return s.pricingMethod === "MARKUP" ? priceFromMarkup(cost, s.markupPercent) : priceFromMargin(cost, s.marginPercent);
}

export function validatePricingSettings(s: PricingSettings): string[] {
  const errors: string[] = [];
  if (!(s.overheadPercent >= 0 && s.overheadPercent <= 300)) errors.push("Overhead must be between 0% and 300%.");
  if (!(s.markupPercent >= 0 && s.markupPercent <= 1000)) errors.push("Markup must be between 0% and 1000%.");
  if (!(s.marginPercent >= 0 && s.marginPercent < 100)) errors.push("Gross margin must be at least 0% and less than 100%.");
  if (!(s.taxPercent >= 0 && s.taxPercent <= 50)) errors.push("Tax must be between 0% and 50%.");
  return errors;
}

export function calculateEstimateTotals(
  lines: { cost: CostBreakdown; incomplete?: number; usesDemoData?: boolean }[],
  s: PricingSettings,
): EstimateTotals {
  let sum = emptyBreakdown();
  let incomplete = 0;
  let demo = false;
  for (const l of lines) {
    sum = addBreakdown(sum, l.cost);
    incomplete += l.incomplete ?? 0;
    demo = demo || !!l.usesDemoData;
  }
  const overhead = sum.direct * (s.overheadPercent / 100);
  const costWithOverhead = sum.direct + overhead;
  const sellingPrice =
    s.pricingMethod === "MARKUP"
      ? priceFromMarkup(costWithOverhead, s.markupPercent)
      : priceFromMargin(costWithOverhead, s.marginPercent);
  const profit = sellingPrice - costWithOverhead;
  let tax = 0;
  if (s.taxBasis === "SELLING_PRICE") tax = sellingPrice * (s.taxPercent / 100);
  else if (s.taxBasis === "MATERIALS") tax = sum.material * (s.taxPercent / 100);
  const customerPrice = sellingPrice + tax;
  return {
    material: round2(sum.material),
    labor: round2(sum.labor),
    equipment: round2(sum.equipment),
    subcontractor: round2(sum.subcontractor),
    allowance: round2(sum.allowance),
    other: round2(sum.other),
    direct: round2(sum.direct),
    laborHours: Math.round(sum.laborHours * 100) / 100,
    overhead: round2(overhead),
    costWithOverhead: round2(costWithOverhead),
    profit: round2(profit),
    sellingPrice: round2(sellingPrice),
    tax: round2(tax),
    customerPrice: round2(customerPrice),
    grossMarginPercent: sellingPrice > 0 ? round2((profit / sellingPrice) * 100) : 0,
    effectiveMarkupPercent: costWithOverhead > 0 ? round2((profit / costWithOverhead) * 100) : 0,
    pricingMethod: s.pricingMethod,
    incompleteItems: incomplete,
    usesDemoData: demo,
  };
}
