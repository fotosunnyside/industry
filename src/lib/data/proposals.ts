import "server-only";
import { ensureProposalToken } from "@/lib/proposal-links";
import type { Tx } from "@/lib/db";
import { computeEstimate } from "./estimates";

export interface ProposalScopeSection {
  name: string;
  items: { name: string; description: string | null; price: number | null }[];
  total: number;
}

export interface ProposalOptionInput {
  tier: "GOOD" | "BETTER" | "BEST" | "OPTION";
  name: string;
  description?: string | null;
  price: number;
  isRecommended?: boolean;
}

export const DEFAULT_TERMS = `1. This proposal is based on the scope described above. Changes to the scope will be documented by written change order.
2. Concealed conditions (rot, damaged framing, code-required upgrades) discovered during work are not included and will be priced separately.
3. Allowances are estimates; final cost is adjusted to actual quantities used.
4. Warranty: workmanship warranted for one (1) year from completion. Manufacturer warranties apply to materials.
5. Payment is due per the payment schedule. Balances over 30 days may incur a late fee where permitted by law.`;

export const DEFAULT_EXCLUSIONS = "Permits and fees unless listed. Engineering, surveys, hazardous material abatement, and repairs to concealed conditions.";

/** Builds a customer-facing scope from the estimate. Internal costs, markup and notes are never copied. */
export async function buildProposalScope(tx: Tx, estimateId: string): Promise<{ sections: ProposalScopeSection[]; allowances: string[]; subtotal: number; tax: number; total: number }> {
  const computed = await computeEstimate(tx, estimateId);
  if (!computed) throw new Error("Estimate not found");
  const allowances: string[] = [];
  const sections: ProposalScopeSection[] = computed.sections
    .filter((s) => s.assemblies.length + s.items.length > 0)
    .map((s) => {
      const items = [
        ...s.assemblies.map((a) => {
          for (const c of a.result.components) {
            if (c.costType === "ALLOWANCE" && c.status === "COMPLETE" && (c.quantity ?? 0) > 0) {
              allowances.push(`${c.name}: ${Number(c.quantity?.toFixed(2))} ${c.unit}`);
            }
          }
          const primary = a.snapshot.inputs.find((i) => i.key === a.snapshot.primaryInput);
          const qty = primary ? a.inputs[primary.key] : null;
          const qtyLabel = qty !== null && qty !== undefined && primary ? ` — ${qty.toLocaleString("en-US")} ${primary.unit}` : "";
          return { name: `${a.name}${qtyLabel}`, description: a.customerDescription ?? a.snapshot.description ?? null, price: a.sellingPrice };
        }),
        ...s.items.map((i) => ({ name: i.description, description: null, price: i.sellingPrice })),
      ];
      return { name: s.name, items, total: Math.round(s.sellingPrice * 100) / 100 };
    });
  return {
    sections,
    allowances,
    subtotal: computed.totals.sellingPrice,
    tax: computed.totals.tax,
    total: computed.totals.customerPrice,
  };
}

export async function createProposalFromEstimate(
  tx: Tx,
  args: {
    estimateId: string;
    companyId: string;
    userId: string;
    options?: ProposalOptionInput[];
    introMessage?: string | null;
  },
): Promise<string> {
  const [est] = await tx<{ projectId: string; title: string; clientId: string | null }[]>`
    select e.project_id, e.title, p.client_id from estimates e join projects p on p.id = e.project_id where e.id = ${args.estimateId}`;
  if (!est) throw new Error("Estimate not found");
  const [settings] = await tx<{ proposalValidityDays: number; defaultPaymentSchedule: unknown; defaultExclusions: string | null }[]>`
    select proposal_validity_days, default_payment_schedule, default_exclusions from company_settings where company_id = ${args.companyId}`;
  const [company] = await tx<{ defaultTerms: string | null }[]>`select default_terms from companies where id = ${args.companyId}`;
  const scope = await buildProposalScope(tx, args.estimateId);
  const [{ num }] = await tx<{ num: string }[]>`select next_document_number(${args.companyId}, 'PROPOSAL') as num`;
  const validUntil = new Date(Date.now() + (settings?.proposalValidityDays ?? 30) * 86400000).toISOString().slice(0, 10);
  const [p] = await tx<{ id: string; linkNonce: string }[]>`
    insert into proposals (company_id, estimate_id, project_id, client_id, proposal_number, title, intro_message,
      scope_sections, allowances, exclusions, terms, payment_schedule, valid_until, subtotal, tax, total, created_by)
    values (${args.companyId}, ${args.estimateId}, ${est.projectId}, ${est.clientId}, ${num}, ${est.title},
      ${args.introMessage ?? "Thank you for the opportunity to bid your project. Below is our proposal for the work described."},
      ${tx.json(scope.sections as unknown as Parameters<typeof tx.json>[0])}, ${scope.allowances.join("\n") || null},
      ${settings?.defaultExclusions ?? DEFAULT_EXCLUSIONS}, ${company?.defaultTerms ?? DEFAULT_TERMS},
      ${tx.json((settings?.defaultPaymentSchedule ?? []) as Parameters<typeof tx.json>[0])}, ${validUntil},
      ${scope.subtotal}, ${scope.tax}, ${scope.total}, ${args.userId})
    returning id, link_nonce`;
  await ensureProposalToken(tx, { ...p, publicTokenHash: null });
  let order = 0;
  for (const o of args.options ?? []) {
    await tx`
      insert into proposal_options (proposal_id, company_id, tier, name, description, price, is_recommended, display_order)
      values (${p.id}, ${args.companyId}, ${o.tier}, ${o.name}, ${o.description ?? null}, ${o.price}, ${o.isRecommended ?? false}, ${order++})`;
  }
  return p.id;
}
