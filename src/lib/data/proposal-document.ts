import "server-only";
import { ensureProposalToken, tokenHash } from "@/lib/proposal-links";
import type { Tx } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";
import type { ProposalScopeSection } from "./proposals";

export interface ProposalDocument {
  id: string;
  token: string;
  number: string;
  title: string;
  status: string;
  createdAt: Date;
  sentAt: Date | null;
  validUntil: string | null;
  introMessage: string | null;
  sections: ProposalScopeSection[];
  showLinePrices: boolean;
  allowances: string | null;
  exclusions: string | null;
  terms: string | null;
  paymentSchedule: { label: string; percent: number }[];
  subtotal: number;
  tax: number;
  total: number;
  selectedOptionId: string | null;
  options: { id: string; tier: string; name: string; description: string | null; price: number; isRecommended: boolean }[];
  company: {
    name: string;
    phone: string | null;
    email: string | null;
    website: string | null;
    address: string | null;
    licenseNumber: string | null;
    accentColor: string;
    footer: string | null;
    logoDataUri: string | null;
  };
  client: { name: string; email: string | null; phone: string | null } | null;
  projectAddress: string | null;
  projectName: string;
  acceptance: { decision: string; signerName: string; signatureText: string | null; optionName: string | null; total: number | null; createdAt: Date } | null;
  questions: { id: string; name: string; email: string | null; question: string; createdAt: Date; answeredAt: Date | null }[];
}

/** Loads everything a customer-facing proposal shows. Internal cost data is intentionally not selected. */
export async function loadProposalDocument(tx: Tx, where: { id?: string; token?: string }): Promise<ProposalDocument | null> {
  const [p] = await tx<{
    id: string;
    linkNonce: string;
    publicTokenHash: string | null;
    proposalNumber: string;
    title: string;
    status: string;
    createdAt: Date;
    sentAt: Date | null;
    validUntil: string | null;
    introMessage: string | null;
    scopeSections: ProposalScopeSection[];
    showLinePrices: boolean;
    allowances: string | null;
    exclusions: string | null;
    terms: string | null;
    paymentSchedule: { label: string; percent: number }[];
    subtotal: number;
    tax: number;
    total: number;
    selectedOptionId: string | null;
    companyId: string;
    projectId: string;
    clientId: string | null;
  }[]>`
    select id, link_nonce, public_token_hash, proposal_number, title, status, created_at, sent_at, valid_until, intro_message, scope_sections, show_line_prices,
           allowances, exclusions, terms, payment_schedule, subtotal, tax, total, selected_option_id, company_id, project_id, client_id
    from proposals where ${where.id ? tx`id = ${where.id}` : tx`public_token_hash = ${tokenHash(where.token ?? "")}`}`;
  if (!p) return null;
  const token = where.token ?? (await ensureProposalToken(tx, p));
  const [c] = await tx<{ name: string; phone: string | null; email: string | null; website: string | null; addressLine1: string | null; city: string | null; state: string | null; postalCode: string | null; licenseNumber: string | null; accentColor: string; proposalFooter: string | null; logoFileId: string | null }[]>`
    select name, phone, email, website, address_line1, city, state, postal_code, license_number, accent_color, proposal_footer, logo_file_id from companies where id = ${p.companyId}`;
  let logoDataUri: string | null = null;
  if (c.logoFileId) {
    const [f] = await tx<{ bucket: string; storagePath: string; mimeType: string }[]>`select bucket, storage_path, mime_type from uploaded_files where id = ${c.logoFileId}`;
    if (f && f.mimeType !== "image/svg+xml") {
      try {
        logoDataUri = `data:${f.mimeType};base64,${(await readStoredFile(f)).toString("base64")}`;
      } catch {
        logoDataUri = null;
      }
    }
  }
  const [client] = p.clientId
    ? await tx<{ firstName: string | null; lastName: string | null; companyName: string | null; email: string | null; phone: string | null }[]>`
        select first_name, last_name, company_name, email, phone from clients where id = ${p.clientId}`
    : [];
  const [project] = await tx<{ name: string; addressLine1: string | null; city: string | null; state: string | null; postalCode: string | null }[]>`
    select name, address_line1, city, state, postal_code from projects where id = ${p.projectId}`;
  const options = await tx<ProposalDocument["options"]>`
    select id, tier, name, description, price, is_recommended from proposal_options where proposal_id = ${p.id} order by display_order`;
  const [acceptance] = await tx<NonNullable<ProposalDocument["acceptance"]>[]>`
    select decision, signer_name, signature_text, option_name, total, created_at from proposal_acceptances where proposal_id = ${p.id} order by created_at desc limit 1`;
  const questions = await tx<ProposalDocument["questions"]>`
    select id, name, email, question, created_at, answered_at from proposal_questions where proposal_id = ${p.id} order by created_at desc`;
  const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(", ") || null;
  return {
    id: p.id,
    token,
    number: p.proposalNumber,
    title: p.title,
    status: p.status,
    createdAt: p.createdAt,
    sentAt: p.sentAt,
    validUntil: p.validUntil,
    introMessage: p.introMessage,
    sections: p.scopeSections,
    showLinePrices: p.showLinePrices,
    allowances: p.allowances,
    exclusions: p.exclusions,
    terms: p.terms,
    paymentSchedule: p.paymentSchedule,
    subtotal: p.subtotal,
    tax: p.tax,
    total: p.total,
    selectedOptionId: p.selectedOptionId,
    options,
    company: {
      name: c.name,
      phone: c.phone,
      email: c.email,
      website: c.website,
      address: join(c.addressLine1, c.city, [c.state, c.postalCode].filter(Boolean).join(" ") || null),
      licenseNumber: c.licenseNumber,
      accentColor: c.accentColor,
      footer: c.proposalFooter,
      logoDataUri,
    },
    client: client
      ? { name: [client.firstName, client.lastName].filter(Boolean).join(" ") || client.companyName || "Client", email: client.email, phone: client.phone }
      : null,
    projectAddress: join(project.addressLine1, project.city, [project.state, project.postalCode].filter(Boolean).join(" ") || null),
    projectName: project.name,
    acceptance: acceptance ?? null,
    questions,
  };
}
