"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withService, withTenant } from "@/lib/db";
import { ACTIVE_COMPANY_COOKIE, getCompanyContext, requireCompanyAdmin, requireUser } from "@/lib/auth/context";
import { storeFile } from "@/lib/storage";
import { tradesForWorkTypes } from "@/lib/trades";
import { PLANS, type PlanKey } from "@/lib/billing/plans";
import { randomToken, sha256 } from "@/lib/auth/password";
import { sendEmail } from "@/lib/email";
import { config } from "@/lib/config";
import { validateTierOrder, type PriceTier } from "@/lib/engine";
import { logActivity } from "@/lib/data/estimates";
import { run, UserError, type ActionResult } from "./helpers";

export async function switchCompanyAction(companyId: string): Promise<void> {
  const user = await requireUser();
  const ok = await withService(async (tx) => (await tx`select 1 from company_members where company_id = ${companyId} and user_id = ${user.id}`).length > 0);
  if (ok) (await cookies()).set(ACTIVE_COMPANY_COOKIE, companyId, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" });
  redirect("/app");
}

const OnboardingSchema = z.object({
  companyName: z.string().trim().min(2, "Enter your company name.").max(120),
  fullName: z.string().trim().min(2, "Enter your name.").max(120),
  postalCode: z.string().trim().regex(/^[A-Za-z0-9 -]{3,10}$/, "Enter a valid ZIP / postal code."),
  serviceRadius: z.coerce.number().int().min(0).max(1000),
  overheadPercent: z.coerce.number().min(0).max(300),
  profitPercent: z.coerce.number().min(0).max(99),
  pricingMethod: z.enum(["MARKUP", "MARGIN"]),
  taxPercent: z.coerce.number().min(0).max(50),
  unitSystem: z.enum(["imperial", "metric"]),
  workTypes: z.array(z.string()).min(1, "Choose at least one type of work."),
  plan: z.enum(["FREE", "SOLO", "PRO", "COMPANY"]).optional(),
});

export async function completeOnboardingAction(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await requireUser();
    const data = OnboardingSchema.parse({
      companyName: form.get("companyName"),
      fullName: form.get("fullName"),
      postalCode: form.get("postalCode"),
      serviceRadius: form.get("serviceRadius") || 0,
      overheadPercent: form.get("overheadPercent"),
      profitPercent: form.get("profitPercent"),
      pricingMethod: form.get("pricingMethod") ?? "MARKUP",
      taxPercent: form.get("taxPercent") || 0,
      unitSystem: form.get("unitSystem") ?? "imperial",
      workTypes: form.getAll("workTypes").map(String),
      plan: form.get("plan") || undefined,
    });
    const logo = form.get("logo");
    const existing = await getCompanyContext();
    const companyId = await withService(async (tx) => {
      const prefix = data.postalCode.replace(/\s/g, "").slice(0, 3);
      const [region] = await tx<{ id: string }[]>`select id from regions where ${prefix} = any(postal_prefixes) limit 1`;
      await tx`update users set full_name = ${data.fullName} where id = ${user.id}`;
      const trades = tradesForWorkTypes(data.workTypes);
      let cid = existing?.company.id;
      if (cid && existing?.role !== "OWNER" && existing?.role !== "ADMIN") throw new UserError("Only an owner or admin can change company setup.");
      if (cid) {
        await tx`update companies set name = ${data.companyName}, postal_code = ${data.postalCode}, region_id = ${region?.id ?? null},
                 service_radius_miles = ${data.serviceRadius}, unit_system = ${data.unitSystem}, trades = ${trades}, onboarding_completed_at = now()
                 where id = ${cid}`;
      } else {
        const [c] = await tx<{ id: string }[]>`
          insert into companies (name, postal_code, region_id, service_radius_miles, unit_system, trades, onboarding_completed_at)
          values (${data.companyName}, ${data.postalCode}, ${region?.id ?? null}, ${data.serviceRadius}, ${data.unitSystem}, ${trades}, now())
          returning id`;
        cid = c.id;
        await tx`insert into company_members (company_id, user_id, role) values (${cid}, ${user.id}, 'OWNER')`;
        const plan: PlanKey = data.plan ?? "PRO";
        await tx`insert into subscriptions (company_id, plan, status, provider, current_period_end)
                 values (${cid}, ${plan}, ${plan === "FREE" ? "ACTIVE" : "TRIALING"}, 'DEVELOPMENT', ${plan === "FREE" ? null : new Date(Date.now() + 14 * 86400000)})`;
      }
      await tx`
        insert into company_settings (company_id, overhead_percent, pricing_method, markup_percent, margin_percent, tax_percent, tax_basis)
        values (${cid}, ${data.overheadPercent}, ${data.pricingMethod}, ${data.pricingMethod === "MARKUP" ? data.profitPercent : 15},
                ${data.pricingMethod === "MARGIN" ? data.profitPercent : 15}, ${data.taxPercent}, ${data.taxPercent > 0 ? "SELLING_PRICE" : "NONE"})
        on conflict (company_id) do update set overhead_percent = excluded.overhead_percent, pricing_method = excluded.pricing_method,
          markup_percent = excluded.markup_percent, margin_percent = excluded.margin_percent, tax_percent = excluded.tax_percent, tax_basis = excluded.tax_basis`;
      // Data contribution is opt-in: only an explicit tick turns it on, and the consent is recorded.
      if (form.get("dataContribution") === "on") {
        await tx`update company_settings set data_contribution_opt_in = true, data_contribution_updated_at = now(), data_contribution_updated_by = ${user.id} where company_id = ${cid}`;
        await tx`insert into data_contribution_consents (company_id, granted, scope, granted_by) values (${cid}, true, ${["ANONYMIZED_AGGREGATED_COSTS"]}, ${user.id})`;
      }
      await tx`insert into activity_log (company_id, user_id, entity_type, entity_id, action, summary) values (${cid}, ${user.id}, 'company', ${cid}, 'onboarded', 'Company setup completed')`;
      return cid!;
    });
    if (logo instanceof File && logo.size > 0) {
      const stored = await storeFile({ companyId, purpose: "LOGO", fileName: logo.name, declaredType: logo.type, data: Buffer.from(await logo.arrayBuffer()) });
      await withService(async (tx) => {
        const [f] = await tx<{ id: string }[]>`
          insert into uploaded_files (company_id, uploaded_by, bucket, storage_path, file_name, mime_type, size_bytes, purpose)
          values (${companyId}, ${user.id}, ${stored.bucket}, ${stored.storagePath}, ${stored.fileName}, ${stored.mimeType}, ${stored.sizeBytes}, 'LOGO') returning id`;
        await tx`update companies set logo_file_id = ${f.id} where id = ${companyId}`;
      });
    }
    (await cookies()).set(ACTIVE_COMPANY_COOKIE, companyId, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" });
    return undefined;
  });
}

const BrandingSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  email: z.string().trim().email("Enter a valid email.").max(254).optional().or(z.literal("")),
  website: z.string().trim().max(200).optional().or(z.literal("")),
  addressLine1: z.string().trim().max(200).optional().or(z.literal("")),
  city: z.string().trim().max(100).optional().or(z.literal("")),
  state: z.string().trim().max(40).optional().or(z.literal("")),
  postalCode: z.string().trim().max(12).optional().or(z.literal("")),
  licenseNumber: z.string().trim().max(80).optional().or(z.literal("")),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Use a hex color like #F5B700."),
  proposalFooter: z.string().trim().max(1000).optional().or(z.literal("")),
  defaultTerms: z.string().trim().max(8000).optional().or(z.literal("")),
});

export async function updateCompanyBrandingAction(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireCompanyAdmin();
    const d = BrandingSchema.parse(Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")));
    if (!ctx.can.customBranding && d.accentColor.toLowerCase() !== "#f5b700") throw new UserError("Custom branding is included in Solo and above.");
    const n = (v?: string) => (v ? v : null);
    await withTenant(ctx.user.id, async (tx) => {
      await tx`update companies set name = ${d.name}, phone = ${n(d.phone)}, email = ${n(d.email)}, website = ${n(d.website)},
               address_line1 = ${n(d.addressLine1)}, city = ${n(d.city)}, state = ${n(d.state)}, postal_code = ${n(d.postalCode)},
               license_number = ${n(d.licenseNumber)}, accent_color = ${d.accentColor}, proposal_footer = ${n(d.proposalFooter)},
               default_terms = ${n(d.defaultTerms)}
               where id = ${ctx.company.id}`;
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "company", entityId: ctx.company.id, action: "updated", summary: "Updated company branding" });
    });
    const logo = form.get("logo");
    if (logo instanceof File && logo.size > 0) {
      const stored = await storeFile({ companyId: ctx.company.id, purpose: "LOGO", fileName: logo.name, declaredType: logo.type, data: Buffer.from(await logo.arrayBuffer()) });
      await withTenant(ctx.user.id, async (tx) => {
        const [f] = await tx<{ id: string }[]>`
          insert into uploaded_files (company_id, uploaded_by, bucket, storage_path, file_name, mime_type, size_bytes, purpose)
          values (${ctx.company.id}, ${ctx.user.id}, ${stored.bucket}, ${stored.storagePath}, ${stored.fileName}, ${stored.mimeType}, ${stored.sizeBytes}, 'LOGO') returning id`;
        await tx`update companies set logo_file_id = ${f.id} where id = ${ctx.company.id}`;
      });
    }
    revalidatePath("/app", "layout");
    return undefined;
  });
}

const DefaultsSchema = z.object({
  overheadPercent: z.coerce.number().min(0).max(300),
  pricingMethod: z.enum(["MARKUP", "MARGIN"]),
  markupPercent: z.coerce.number().min(0).max(1000),
  marginPercent: z.coerce.number().min(0).max(99.99),
  taxPercent: z.coerce.number().min(0).max(50),
  taxBasis: z.enum(["SELLING_PRICE", "MATERIALS", "NONE"]),
  allowDemoPricing: z.coerce.boolean(),
  supplierMaxAgeDays: z.coerce.number().int().min(7).max(3650),
  actualMaxAgeDays: z.coerce.number().int().min(30).max(3650),
  unitSystem: z.enum(["imperial", "metric"]),
});

export async function updateEstimatingDefaultsAction(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireCompanyAdmin();
    const d = DefaultsSchema.parse({ ...Object.fromEntries(form.entries()), allowDemoPricing: form.get("allowDemoPricing") === "on" });
    const tierOrder = form.get("tierOrder");
    let tiers: PriceTier[] | null = null;
    if (typeof tierOrder === "string" && tierOrder) {
      tiers = tierOrder.split(",") as PriceTier[];
      const err = validateTierOrder(tiers);
      if (err) throw new UserError(err);
    }
    await withTenant(ctx.user.id, async (tx) => {
      await tx`update company_settings set overhead_percent = ${d.overheadPercent}, pricing_method = ${d.pricingMethod}, markup_percent = ${d.markupPercent},
               margin_percent = ${d.marginPercent}, tax_percent = ${d.taxPercent}, tax_basis = ${d.taxBasis}, allow_demo_pricing = ${d.allowDemoPricing},
               supplier_max_age_days = ${d.supplierMaxAgeDays}, actual_max_age_days = ${d.actualMaxAgeDays}, price_tier_order = ${tiers}
               where company_id = ${ctx.company.id}`;
      await tx`update companies set unit_system = ${d.unitSystem} where id = ${ctx.company.id}`;
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "company", action: "updated", summary: "Updated estimating defaults" });
    });
    revalidatePath("/app", "layout");
    return undefined;
  });
}

const ProposalDefaultsSchema = z.object({
  proposalValidityDays: z.coerce.number().int().min(1).max(365),
  defaultExclusions: z.string().max(4000).optional(),
  schedule: z.string().max(4000),
});

export async function updateProposalDefaultsAction(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireCompanyAdmin();
    const d = ProposalDefaultsSchema.parse(Object.fromEntries(form.entries()));
    const schedule = z
      .array(z.object({ label: z.string().min(1).max(120), percent: z.number().min(0).max(100) }))
      .max(12)
      .parse(JSON.parse(d.schedule));
    const total = schedule.reduce((a, s) => a + s.percent, 0);
    if (schedule.length && Math.abs(total - 100) > 0.01) throw new UserError(`Payment schedule must total 100% (currently ${total}%).`);
    await withTenant(ctx.user.id, (tx) => tx`update company_settings set proposal_validity_days = ${d.proposalValidityDays}, default_exclusions = ${d.defaultExclusions || null},
      default_payment_schedule = ${tx.json(schedule)} where company_id = ${ctx.company.id}`);
    return undefined;
  });
}

export async function updateProfileAction(form: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await requireUser();
    const fullName = z.string().trim().min(2).max(120).parse(form.get("fullName"));
    await withTenant(user.id, (tx) => tx`update users set full_name = ${fullName} where id = ${user.id}`);
    revalidatePath("/app", "layout");
    return undefined;
  });
}

export async function setDataContributionAction(optIn: boolean): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireCompanyAdmin();
    await withTenant(ctx.user.id, async (tx) => {
      await tx`update company_settings set data_contribution_opt_in = ${optIn}, data_contribution_updated_at = now(), data_contribution_updated_by = ${ctx.user.id} where company_id = ${ctx.company.id}`;
      await tx`insert into data_contribution_consents (company_id, granted, scope, granted_by) values (${ctx.company.id}, ${optIn}, ${["ANONYMIZED_AGGREGATED_COSTS"]}, ${ctx.user.id})`;
      await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "company", action: optIn ? "consent_granted" : "consent_revoked", summary: optIn ? "Opted in to anonymized data contribution" : "Opted out of data contribution" });
    });
    revalidatePath("/app/settings");
    return undefined;
  });
}

export async function inviteMemberAction(form: FormData): Promise<ActionResult<{ link?: string }>> {
  return run(async () => {
    const ctx = await requireCompanyAdmin();
    if (!ctx.can.team) throw new UserError("Multiple users are included in the Company plan.");
    const email = z.string().trim().toLowerCase().email().parse(form.get("email"));
    const role = z.enum(["ADMIN", "ESTIMATOR", "VIEWER"]).parse(form.get("role"));
    const token = randomToken(24);
    await withTenant(ctx.user.id, (tx) => tx`insert into company_invitations (company_id, email, role, token_hash, invited_by, expires_at)
      values (${ctx.company.id}, ${email}, ${role}, ${sha256(token)}, ${ctx.user.id}, now() + interval '14 days')`);
    const link = `${config.appUrl}/app/invite?token=${token}`;
    const { delivered } = await sendEmail({ to: email, subject: `${ctx.user.fullName ?? "A teammate"} invited you to ${ctx.company.name} on Industry Estimating`, text: `Accept your invitation: ${link}` });
    return { link: delivered ? undefined : link };
  });
}

export async function acceptInvitationAction(token: string): Promise<ActionResult> {
  return run(async () => {
    const user = await requireUser();
    const companyId = await withService(async (tx) => {
      const [inv] = await tx<{ id: string; companyId: string; role: string; email: string }[]>`
        select id, company_id, role, email from company_invitations where token_hash = ${sha256(token)} and accepted_at is null and expires_at > now()`;
      if (!inv) throw new UserError("This invitation is invalid or has expired.");
      if (inv.email.toLowerCase() !== user.email.toLowerCase()) throw new UserError(`This invitation was sent to ${inv.email}. Sign in with that email to accept.`);
      await tx`insert into company_members (company_id, user_id, role) values (${inv.companyId}, ${user.id}, ${inv.role}) on conflict do nothing`;
      await tx`update company_invitations set accepted_at = now() where id = ${inv.id}`;
      return inv.companyId;
    });
    (await cookies()).set(ACTIVE_COMPANY_COOKIE, companyId, { httpOnly: true, sameSite: "lax", path: "/" });
    return undefined;
  });
}

export async function updateMemberRoleAction(memberId: string, role: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireCompanyAdmin();
    const r = z.enum(["OWNER", "ADMIN", "ESTIMATOR", "VIEWER"]).parse(role);
    await withTenant(ctx.user.id, async (tx) => {
      const [m] = await tx<{ userId: string; role: string }[]>`select user_id, role from company_members where id = ${memberId} and company_id = ${ctx.company.id}`;
      if (!m) throw new UserError("Member not found.");
      if (m.role === "OWNER" && r !== "OWNER") {
        const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from company_members where company_id = ${ctx.company.id} and role = 'OWNER'`;
        if (n <= 1) throw new UserError("A company needs at least one owner.");
      }
      await tx`update company_members set role = ${r} where id = ${memberId}`;
    });
    revalidatePath("/app/settings/team");
    return undefined;
  });
}

export async function removeMemberAction(memberId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireCompanyAdmin();
    await withTenant(ctx.user.id, async (tx) => {
      const [m] = await tx<{ userId: string; role: string }[]>`select user_id, role from company_members where id = ${memberId} and company_id = ${ctx.company.id}`;
      if (!m) throw new UserError("Member not found.");
      if (m.userId === ctx.user.id) throw new UserError("You can't remove yourself.");
      if (m.role === "OWNER") throw new UserError("Transfer ownership before removing an owner.");
      await tx`delete from company_members where id = ${memberId}`;
    });
    revalidatePath("/app/settings/team");
    return undefined;
  });
}

/** Development subscription state (used when Stripe is not configured). */
export async function setDevelopmentPlanAction(plan: string, interval: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireCompanyAdmin();
    const p = z.enum(["FREE", "SOLO", "PRO", "COMPANY"]).parse(plan);
    const i = z.enum(["MONTHLY", "YEARLY"]).parse(interval);
    if (ctx.subscription?.provider === "STRIPE") throw new UserError("This subscription is managed by Stripe. Use the billing portal.");
    await withService((tx) => tx`
      insert into subscriptions (company_id, plan, status, provider, billing_interval, current_period_end)
      values (${ctx.company.id}, ${p}, 'ACTIVE', 'DEVELOPMENT', ${i}, ${new Date(Date.now() + (i === "YEARLY" ? 365 : 30) * 86400000)})
      on conflict (company_id) do update set plan = excluded.plan, status = 'ACTIVE', billing_interval = excluded.billing_interval,
        current_period_end = excluded.current_period_end, provider = 'DEVELOPMENT'`);
    await withTenant(ctx.user.id, (tx) => logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "subscription", action: "changed", summary: `Development plan set to ${PLANS[p].name} (${i.toLowerCase()})` }));
    revalidatePath("/app", "layout");
    return undefined;
  });
}
