"use server";

import { ensureProposalToken, isWellFormedToken, newLinkNonce, proposalUrl, tokenHash } from "@/lib/proposal-links";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { withService, withTenant } from "@/lib/db";
import { requireEditor } from "@/lib/auth/context";
import { buildProposalScope, createProposalFromEstimate } from "@/lib/data/proposals";
import { logActivity } from "@/lib/data/estimates";
import { rateLimit } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/email";
import { run, UserError, type ActionResult } from "./helpers";

const OptionSchema = z.object({
  tier: z.enum(["GOOD", "BETTER", "BEST", "OPTION"]),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(1000).optional().nullable(),
  price: z.number().finite().nonnegative(),
  isRecommended: z.boolean().optional(),
});

export async function createProposalAction(estimateId: string, options: z.input<typeof OptionSchema>[] = []): Promise<ActionResult<{ proposalId: string }>> {
  return run(async () => {
    const ctx = await requireEditor();
    const opts = z.array(OptionSchema).max(6).parse(options);
    return withTenant(ctx.user.id, async (tx) => {
      const [e] = await tx<{ incompleteItems: number; title: string }[]>`select incomplete_items, title from estimates where id = ${estimateId} and company_id = ${ctx.company.id}`;
      if (!e) throw new UserError("Estimate not found.");
      const proposalId = await createProposalFromEstimate(tx, { estimateId, companyId: ctx.company.id, userId: ctx.user.id, options: opts });
      await tx`update estimates set status = case when status = 'DRAFT' then 'READY' else status end where id = ${estimateId}`;
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "proposal", entityId: proposalId, action: "created", summary: `Created proposal for “${e.title}”` });
      return { proposalId };
    });
  });
}

const UpdateSchema = z.object({
  title: z.string().trim().min(1).max(160),
  introMessage: z.string().max(4000).nullable(),
  allowances: z.string().max(4000).nullable(),
  exclusions: z.string().max(4000).nullable(),
  terms: z.string().max(10000).nullable(),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  showLinePrices: z.boolean(),
  paymentSchedule: z.array(z.object({ label: z.string().min(1).max(120), percent: z.number().min(0).max(100) })).max(12),
  options: z.array(OptionSchema.extend({ id: z.string().uuid().optional() })).max(6),
});

export async function updateProposalAction(proposalId: string, input: z.input<typeof UpdateSchema>): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    const d = UpdateSchema.parse(input);
    const total = d.paymentSchedule.reduce((a, s) => a + s.percent, 0);
    if (d.paymentSchedule.length && Math.abs(total - 100) > 0.01) throw new UserError(`Payment schedule must total 100% (currently ${total}%).`);
    await withTenant(ctx.user.id, async (tx) => {
      const [p] = await tx<{ status: string }[]>`select status from proposals where id = ${proposalId} and company_id = ${ctx.company.id}`;
      if (!p) throw new UserError("Proposal not found.");
      if (p.status === "ACCEPTED") throw new UserError("This proposal was accepted and can no longer be edited.");
      await tx`update proposals set title = ${d.title}, intro_message = ${d.introMessage}, allowances = ${d.allowances}, exclusions = ${d.exclusions}, terms = ${d.terms},
               valid_until = ${d.validUntil}, show_line_prices = ${d.showLinePrices}, payment_schedule = ${tx.json(d.paymentSchedule)} where id = ${proposalId}`;
      await tx`delete from proposal_options where proposal_id = ${proposalId}`;
      let order = 0;
      for (const o of d.options) {
        await tx`insert into proposal_options (proposal_id, company_id, tier, name, description, price, is_recommended, display_order)
                 values (${proposalId}, ${ctx.company.id}, ${o.tier}, ${o.name}, ${o.description ?? null}, ${o.price}, ${o.isRecommended ?? false}, ${order++})`;
      }
    });
    revalidatePath(`/app/proposals/${proposalId}`);
    return undefined;
  });
}

/** Re-sync scope and totals from the current estimate (before sending). */
export async function syncProposalFromEstimateAction(proposalId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    await withTenant(ctx.user.id, async (tx) => {
      const [p] = await tx<{ estimateId: string; status: string }[]>`select estimate_id, status from proposals where id = ${proposalId} and company_id = ${ctx.company.id}`;
      if (!p) throw new UserError("Proposal not found.");
      if (p.status === "ACCEPTED") throw new UserError("Accepted proposals can't change.");
      const scope = await buildProposalScope(tx, p.estimateId);
      await tx`update proposals set scope_sections = ${tx.json(scope.sections as unknown as Parameters<typeof tx.json>[0])}, subtotal = ${scope.subtotal}, tax = ${scope.tax}, total = ${scope.total},
               allowances = coalesce(nullif(${scope.allowances.join("\n")}, ''), allowances) where id = ${proposalId}`;
    });
    revalidatePath(`/app/proposals/${proposalId}`);
    return undefined;
  });
}

export async function sendProposalAction(proposalId: string, toEmail?: string): Promise<ActionResult<{ url: string; delivered: boolean }>> {
  return run(async () => {
    const ctx = await requireEditor();
    return withTenant(ctx.user.id, async (tx) => {
      const [p] = await tx<{ id: string; linkNonce: string; publicTokenHash: string | null; status: string; estimateId: string; projectId: string; title: string; clientEmail: string | null; total: number }[]>`
        select p.id, p.link_nonce, p.public_token_hash, p.status, p.estimate_id, p.project_id, p.title, c.email as client_email, p.total
        from proposals p left join clients c on c.id = p.client_id where p.id = ${proposalId} and p.company_id = ${ctx.company.id}`;
      if (!p) throw new UserError("Proposal not found.");
      const url = proposalUrl(await ensureProposalToken(tx, p));
      const to = toEmail?.trim() || p.clientEmail;
      let delivered = false;
      if (to) {
        z.string().email().parse(to);
        delivered = (await sendEmail({ to, subject: `${ctx.company.name}: proposal for ${p.title}`, text: `Hello,\n\nYour proposal from ${ctx.company.name} is ready to review:\n${url}\n\nYou can review options, ask a question, and accept online.\n\nThank you!` })).delivered;
      }
      if (p.status === "DRAFT") {
        await tx`update proposals set status = 'SENT', sent_at = now() where id = ${proposalId}`;
        await tx`update estimates set status = 'SENT' where id = ${p.estimateId} and status in ('DRAFT', 'READY')`;
        await tx`update projects set status = 'PROPOSAL_SENT' where id = ${p.projectId} and status in ('LEAD', 'ESTIMATING', 'ESTIMATE_READY')`;
      }
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "proposal", entityId: proposalId, action: "sent", summary: `Shared proposal “${p.title}”${to ? ` with ${to}` : ""}` });
      return { url, delivered };
    });
  });
}

export async function regenerateProposalLinkAction(proposalId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    await withTenant(ctx.user.id, async (tx) => {
      const [p] = await tx<{ id: string; linkNonce: string }[]>`
        update proposals set link_nonce = ${newLinkNonce()} where id = ${proposalId} and company_id = ${ctx.company.id} returning id, link_nonce`;
      if (!p) throw new UserError("Proposal not found.");
      await ensureProposalToken(tx, { ...p, publicTokenHash: null });
    });
    revalidatePath(`/app/proposals/${proposalId}`);
    return undefined;
  });
}

export async function markQuestionAnsweredAction(questionId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    await withTenant(ctx.user.id, (tx) => tx`update proposal_questions set answered_at = now() where id = ${questionId} and company_id = ${ctx.company.id}`);
    revalidatePath("/app/proposals");
    return undefined;
  });
}

// ─────────────── Public (customer) actions — authorized by the secure token ───────────────

async function clientMeta() {
  const h = await headers();
  return { ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null, ua: h.get("user-agent")?.slice(0, 300) ?? null };
}

async function loadByToken(token: string) {
  if (!isWellFormedToken(token)) throw new UserError("This proposal link is invalid.");
  return withService(async (tx) => {
    const [p] = await tx<{ id: string; companyId: string; estimateId: string; projectId: string; status: string; validUntil: string | null; total: number; title: string }[]>`
      select id, company_id, estimate_id, project_id, status, valid_until, total, title from proposals where public_token_hash = ${tokenHash(token)}`;
    if (!p) throw new UserError("This proposal link is invalid or has been replaced.");
    return p;
  });
}

export async function recordProposalViewAction(token: string): Promise<void> {
  try {
    const p = await loadByToken(token);
    await withService(async (tx) => {
      await tx`insert into proposal_events (proposal_id, company_id, event_type) values (${p.id}, ${p.companyId}, 'VIEWED')`;
      if (p.status === "SENT") {
        await tx`update proposals set status = 'VIEWED', viewed_at = now() where id = ${p.id}`;
        await tx`update estimates set status = 'VIEWED' where id = ${p.estimateId} and status = 'SENT'`;
      }
    });
  } catch {
    /* ignore */
  }
}

const DecisionSchema = z.object({
  decision: z.enum(["ACCEPTED", "DECLINED"]),
  signerName: z.string().trim().min(2, "Type your full name.").max(120),
  signerEmail: z.string().trim().email("Enter a valid email.").max(254).optional().or(z.literal("")),
  signature: z.string().trim().max(120).optional(),
  optionId: z.string().uuid().optional().nullable(),
  declineReason: z.string().max(2000).optional(),
  agree: z.boolean().optional(),
});

export async function decideProposalAction(token: string, input: z.input<typeof DecisionSchema>): Promise<ActionResult> {
  return run(async () => {
    const d = DecisionSchema.parse(input);
    const meta = await clientMeta();
    if (!(await rateLimit(`proposal:${token}:${meta.ip}`, 10, 60 * 60 * 1000)).ok) throw new UserError("Too many attempts. Please try again later.");
    const p = await loadByToken(token);
    if (p.status === "ACCEPTED" || p.status === "DECLINED") throw new UserError(`This proposal was already ${p.status.toLowerCase()}.`);
    if (p.validUntil && new Date(`${p.validUntil}T23:59:59`) < new Date()) throw new UserError("This proposal has expired. Please contact the contractor for an updated proposal.");
    if (d.decision === "ACCEPTED") {
      if (!d.agree) throw new UserError("Please confirm you agree to the proposal and terms.");
      if (!d.signature || d.signature.toLowerCase() !== d.signerName.toLowerCase()) throw new UserError("Type your full name exactly as your signature.");
    }
    await withService(async (tx) => {
      const options = await tx<{ id: string; name: string; price: number }[]>`select id, name, price from proposal_options where proposal_id = ${p.id}`;
      let option: { id: string; name: string; price: number } | undefined;
      if (options.length && d.decision === "ACCEPTED") {
        option = options.find((o) => o.id === d.optionId);
        if (!option) throw new UserError("Choose an option before accepting.");
      }
      const total = option?.price ?? p.total;
      await tx`insert into proposal_acceptances (proposal_id, company_id, decision, signer_name, signer_email, signature_text, option_id, option_name, total, decline_reason, ip_address, user_agent)
               values (${p.id}, ${p.companyId}, ${d.decision}, ${d.signerName}, ${d.signerEmail || null}, ${d.signature ?? null}, ${option?.id ?? null}, ${option?.name ?? null},
                       ${total}, ${d.declineReason ?? null}, ${meta.ip}, ${meta.ua})`;
      if (d.decision === "ACCEPTED") {
        await tx`update proposals set status = 'ACCEPTED', accepted_at = now(), selected_option_id = ${option?.id ?? null} where id = ${p.id}`;
        await tx`update estimates set status = 'ACCEPTED' where id = ${p.estimateId}`;
        await tx`update projects set status = 'ACCEPTED' where id = ${p.projectId} and status not in ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED')`;
      } else {
        await tx`update proposals set status = 'DECLINED', declined_at = now() where id = ${p.id}`;
        await tx`update estimates set status = 'DECLINED' where id = ${p.estimateId}`;
      }
      await tx`insert into proposal_events (proposal_id, company_id, event_type, metadata) values (${p.id}, ${p.companyId}, ${d.decision}, ${tx.json({ signer: d.signerName, option: option?.name ?? null })})`;
      await tx`insert into activity_log (company_id, entity_type, entity_id, action, summary)
               values (${p.companyId}, 'proposal', ${p.id}, ${d.decision.toLowerCase()}, ${`${d.signerName} ${d.decision === "ACCEPTED" ? "accepted" : "declined"} “${p.title}”${option ? ` (${option.name})` : ""}`})`;
    });
    revalidatePath(`/proposal/${token}`);
    return undefined;
  });
}

export async function askProposalQuestionAction(token: string, input: { name: string; email?: string; question: string }): Promise<ActionResult> {
  return run(async () => {
    const d = z.object({ name: z.string().trim().min(2).max(120), email: z.string().trim().email().max(254).optional().or(z.literal("")), question: z.string().trim().min(5, "Write your question.").max(3000) }).parse(input);
    const meta = await clientMeta();
    if (!(await rateLimit(`question:${token}:${meta.ip}`, 5, 60 * 60 * 1000)).ok) throw new UserError("Too many questions. Please try again later.");
    const p = await loadByToken(token);
    await withService(async (tx) => {
      await tx`insert into proposal_questions (proposal_id, company_id, name, email, question) values (${p.id}, ${p.companyId}, ${d.name}, ${d.email || null}, ${d.question})`;
      await tx`insert into activity_log (company_id, entity_type, entity_id, action, summary) values (${p.companyId}, 'proposal', ${p.id}, 'question', ${`${d.name} asked a question about “${p.title}”`})`;
    });
    return undefined;
  });
}
