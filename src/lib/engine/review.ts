/**
 * "Review My Estimate" — checks an estimate's scope against related
 * assemblies and templates and returns POTENTIAL ITEMS TO REVIEW.
 * It never claims something was forgotten; it only suggests what to look at.
 */

export interface ReviewRule {
  id: string;
  triggerAssemblyCodes: string[];
  triggerTrades: string[];
  suggestAssemblyCode: string;
  suggestLabel: string;
  reason: string;
}

export interface ReviewTemplate {
  id: string;
  name: string;
  assemblyCodes: string[];
}

export interface ReviewSuggestion {
  key: string;
  assemblyCode: string;
  label: string;
  reasons: string[];
  basis: ("RULE" | "TEMPLATE")[];
}

export interface ReviewInput {
  assemblyCodes: string[];
  trades: string[];
  rules: ReviewRule[];
  templates: ReviewTemplate[];
  /** Assembly codes the estimator dismissed or marked not applicable. */
  decided: string[];
  /** Map of assembly code → display name for template-based suggestions. */
  assemblyNames: Record<string, string>;
}

export function reviewEstimate(input: ReviewInput): ReviewSuggestion[] {
  const present = new Set(input.assemblyCodes);
  const decided = new Set(input.decided);
  const trades = new Set(input.trades);
  const out = new Map<string, ReviewSuggestion>();

  const add = (code: string, label: string, reason: string, basis: "RULE" | "TEMPLATE") => {
    if (present.has(code) || decided.has(code)) return;
    const existing = out.get(code);
    if (existing) {
      if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
      if (!existing.basis.includes(basis)) existing.basis.push(basis);
      return;
    }
    out.set(code, { key: code, assemblyCode: code, label, reasons: [reason], basis: [basis] });
  };

  for (const r of input.rules) {
    const byAssembly = r.triggerAssemblyCodes.some((c) => present.has(c));
    const byTrade = r.triggerTrades.some((t) => trades.has(t));
    if (byAssembly || byTrade) add(r.suggestAssemblyCode, r.suggestLabel, r.reason, "RULE");
  }

  // Templates: only when the estimate clearly resembles a template (≥ 2 shared
  // scopes covering at least half of the template) are its remaining scopes suggested.
  for (const t of input.templates) {
    const overlap = new Set(t.assemblyCodes.filter((c) => present.has(c))).size;
    const size = new Set(t.assemblyCodes).size;
    if (overlap < 2 || overlap / size < 0.5) continue;
    for (const code of t.assemblyCodes) {
      add(code, input.assemblyNames[code] ?? code, `Commonly included in "${t.name}" estimates`, "TEMPLATE");
    }
  }
  return [...out.values()].sort((a, b) => b.reasons.length - a.reasons.length || a.label.localeCompare(b.label));
}
