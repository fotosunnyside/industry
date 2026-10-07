import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, CircleDashed, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { canAdmin, canEdit, requireCompany } from "@/lib/auth/context";
import { PLANS } from "@/lib/billing/plans";
import { AI_MODEL, isAiEnabled, isGoogleAuthEnabled, isStripeEnabled, isSupabaseAuthEnabled, isSupabaseStorageEnabled } from "@/lib/config";
import { withTenant } from "@/lib/db";
import { DEFAULT_TIER_ORDER, type PriceTier } from "@/lib/engine";
import { date } from "@/lib/format";
import { providerStatus } from "@/lib/providers";
import { openBillingPortalAction } from "@/lib/actions/billing";
import { TRADES, tradeLabel } from "@/lib/trades";
import {
  CompanyForm,
  DataContributionToggle,
  EstimatingDefaultsForm,
  LaborRates,
  PasswordForm,
  PlanPicker,
  ProductivityTable,
  ProfileForm,
  ProposalDefaultsForm,
  TeamManager,
  type CompanyValues,
  type LaborRow,
  type ProductivityRow,
} from "../settings-forms";
import { SETTINGS_TABS } from "../tabs";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/app/settings/[tab]">): Promise<Metadata> {
  const { tab } = await params;
  return { title: `${SETTINGS_TABS.find((t) => t.key === tab)?.label ?? "Settings"} · Settings` };
}

function Section({ title, description, children }: { title: string; description?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-display text-lg font-bold text-navy">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function AdminOnly({ admin }: { admin: boolean }) {
  return admin ? null : <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">Only company owners and admins can change these settings.</p>;
}

export default async function SettingsTabPage({ params, searchParams }: PageProps<"/app/settings/[tab]">) {
  const { tab } = await params;
  if (!SETTINGS_TABS.some((t) => t.key === tab)) notFound();
  const ctx = await requireCompany();
  const admin = canAdmin(ctx.role);
  const sp = await searchParams;

  switch (tab) {
    case "profile":
      return (
        <Section title="Your profile" description="How your name appears on estimates and proposals.">
          <ProfileForm fullName={ctx.user.fullName ?? ""} email={ctx.user.email} />
        </Section>
      );

    case "company": {
      const [values] = await withTenant(ctx.user.id, (tx) => tx<CompanyValues[]>`
        select name, phone, email, website, address_line1, city, state, postal_code, license_number, accent_color, proposal_footer, default_terms
        from companies where id = ${ctx.company.id}`);
      return (
        <Section title="Company & branding" description="Shown on proposals and PDFs.">
          <AdminOnly admin={admin} />
          <CompanyForm values={values} canBrand={ctx.can.customBranding} canEdit={admin} logoUrl={ctx.company.logoFileId ? `/api/files/${ctx.company.logoFileId}` : null} />
        </Section>
      );
    }

    case "estimating":
      return (
        <Section title="Estimating defaults" description="Applied to new estimates. Existing estimates keep the settings they were created with.">
          <AdminOnly admin={admin} />
          <EstimatingDefaultsForm
            canEdit={admin}
            values={{
              overheadPercent: ctx.settings.overheadPercent,
              pricingMethod: ctx.settings.pricingMethod,
              markupPercent: ctx.settings.markupPercent,
              marginPercent: ctx.settings.marginPercent,
              taxPercent: ctx.settings.taxPercent,
              taxBasis: ctx.settings.taxBasis,
              allowDemoPricing: ctx.settings.allowDemoPricing,
              supplierMaxAgeDays: ctx.settings.supplierMaxAgeDays,
              actualMaxAgeDays: ctx.settings.actualMaxAgeDays,
              unitSystem: ctx.company.unitSystem,
              tierOrder: (ctx.settings.priceTierOrder as PriceTier[] | null) ?? DEFAULT_TIER_ORDER,
            }}
          />
        </Section>
      );

    case "proposals":
      return (
        <Section title="Proposal defaults" description="Used whenever you create a new proposal. Terms and footer live under Company & branding.">
          <AdminOnly admin={admin} />
          <ProposalDefaultsForm canEdit={admin} validityDays={ctx.settings.proposalValidityDays} exclusions={ctx.settings.defaultExclusions} schedule={ctx.settings.defaultPaymentSchedule ?? []} />
        </Section>
      );

    case "catalog":
      return (
        <Section title="Cost catalog" description="Your saved costs always outrank reference data. Manage them in the Cost Catalog.">
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="brand"><Link href="/app/catalog">Open Cost Catalog</Link></Button>
            <Button asChild variant="outline"><Link href="/app/price-intelligence">Review saved costs</Link></Button>
            <Button asChild variant="outline"><a href="/api/catalog/export">Export company costs (CSV)</a></Button>
          </div>
        </Section>
      );

    case "labor": {
      const trade = typeof sp.trade === "string" && TRADES.some((t) => t.key === sp.trade) ? sp.trade : (ctx.company.trades[0] ?? "general");
      const { labor, productivity } = await withTenant(ctx.user.id, async (tx) => {
        const labor = await tx<(Omit<LaborRow, "company"> & { cBase: number | null; cPayroll: number; cWc: number; cBenefits: number; cOther: number; cRate: number | null })[]>`
          select r.id, r.name, r.trade_key, r.company_id is not null as is_company_role,
            ref.burdened_rate as reference_rate, coalesce(ref.is_demo, false) as reference_demo,
            c.base_wage as c_base, c.payroll_burden_pct as c_payroll, c.workers_comp_pct as c_wc, c.benefits_per_hour as c_benefits, c.other_burden_pct as c_other, c.burdened_rate as c_rate
          from labor_roles r
          left join lateral (
            select burdened_rate, is_demo from labor_rates lr where lr.labor_role_id = r.id
            order by (lr.region_id = ${ctx.company.regionId}) desc nulls last, lr.effective_date desc limit 1
          ) ref on true
          left join company_labor_rates c on c.labor_role_id = r.id and c.company_id = ${ctx.company.id}
          where r.is_active and (r.company_id is null or r.company_id = ${ctx.company.id})
          order by r.company_id nulls first, r.name`;
        const productivity = await tx<ProductivityRow[]>`
          select p.id, p.activity, p.trade_key, p.unit, p.labor_hours_per_unit as reference, p.is_demo as reference_demo, cp.labor_hours_per_unit as company
          from productivity_rates p
          left join company_productivity_rates cp on cp.productivity_rate_id = p.id and cp.company_id = ${ctx.company.id}
          where p.company_id is null and p.trade_key = ${trade}
          order by p.activity`;
        return { labor, productivity };
      });
      const rows: LaborRow[] = labor.map((l) => ({
        id: l.id,
        name: l.name,
        tradeKey: l.tradeKey,
        isCompanyRole: l.isCompanyRole,
        referenceRate: l.referenceRate,
        referenceDemo: l.referenceDemo,
        company: l.cBase === null ? null : { baseWage: l.cBase, payrollBurdenPct: l.cPayroll, workersCompPct: l.cWc, benefitsPerHour: l.cBenefits, otherBurdenPct: l.cOther, burdenedRate: l.cRate ?? 0 },
      }));
      return (
        <div className="space-y-10">
          <Section title="Labor rates" description="Your burdened rates replace reference wages in every new estimate.">
            <LaborRates rows={rows} canEdit={admin} />
          </Section>
          <Section title="Production rates" description="Labor hours per unit. Leave blank to use the reference rate.">
            <form className="flex max-w-sm gap-2">
              <select name="trade" defaultValue={trade} aria-label="Trade" className="h-10 flex-1 rounded-lg border bg-white px-3 text-sm">
                {TRADES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select>
              <Button type="submit" variant="outline">Show</Button>
            </form>
            {productivity.length ? (
              <ProductivityTable rows={productivity} canEdit={canEdit(ctx.role)} />
            ) : (
              <p className="text-sm text-muted-foreground">No reference production rates for {tradeLabel(trade)} yet.</p>
            )}
          </Section>
        </div>
      );
    }

    case "team": {
      const { members, invites } = await withTenant(ctx.user.id, async (tx) => ({
        members: await tx<{ id: string; userId: string; name: string | null; email: string; role: string }[]>`
          select m.id, m.user_id, u.full_name as name, u.email, m.role from company_members m join users u on u.id = m.user_id
          where m.company_id = ${ctx.company.id} order by m.created_at`,
        invites: admin
          ? await tx<{ id: string; email: string; role: string; expiresAt: Date }[]>`
              select id, email, role, expires_at from company_invitations
              where company_id = ${ctx.company.id} and accepted_at is null and expires_at > now() order by created_at desc`
          : [],
      }));
      return (
        <Section title="Team" description="Owners and admins manage settings; estimators build and send estimates; viewers can only look.">
          <TeamManager members={members} invites={invites} currentUserId={ctx.user.id} canManage={admin} canInvite={ctx.can.team} />
        </Section>
      );
    }

    case "subscription": {
      const stripe = isStripeEnabled();
      const sub = ctx.subscription;
      return (
        <Section
          title="Subscription"
          description={
            <>
              You&apos;re on <strong>{PLANS[ctx.plan].name}</strong>
              {sub?.status === "TRIALING" && sub.currentPeriodEnd ? ` (trial ends ${date(sub.currentPeriodEnd)})` : ""}
              {sub?.status === "PAST_DUE" ? " — payment past due" : ""}.
            </>
          }
        >
          {sp.checkout === "success" && <p className="rounded-lg border border-success/40 bg-success/10 p-3 text-sm">Thanks! Your subscription will update as soon as Stripe confirms payment.</p>}
          {!stripe && (
            <p className="rounded-lg border border-dashed border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
              <strong>Development billing.</strong> Stripe isn&apos;t configured in this environment, so plan changes apply immediately without payment. Set STRIPE_SECRET_KEY,
              STRIPE_PRICE_IDS and STRIPE_WEBHOOK_SECRET to enable real checkout.
            </p>
          )}
          <PlanPicker
            current={ctx.plan}
            interval={sub?.billingInterval ?? "MONTHLY"}
            stripeEnabled={stripe}
            canManage={admin}
            plans={Object.values(PLANS).map((p) => ({ key: p.key, name: p.name, monthly: p.monthly, yearlyPerMonth: p.yearlyPerMonth, tagline: p.tagline, features: p.features }))}
          />
          {stripe && sub?.provider === "STRIPE" && admin && (
            <form action={openBillingPortalAction}>
              <Button type="submit" variant="outline"><ExternalLink className="size-4" /> Manage billing in Stripe</Button>
            </form>
          )}
        </Section>
      );
    }

    case "integrations": {
      const core = [
        { name: "AI scope assistance", configured: isAiEnabled(), detail: isAiEnabled() ? `Claude (${AI_MODEL}) interprets scope. Pricing math is always done by the Cost Engine.` : "Not configured — the built-in keyword interpreter is used instead. Set ANTHROPIC_API_KEY to enable." },
        { name: "Supabase Auth", configured: isSupabaseAuthEnabled(), detail: isSupabaseAuthEnabled() ? "Sign-in is handled by Supabase Auth." : "Local email + password sign-in is active." },
        { name: "Google sign-in", configured: isGoogleAuthEnabled(), detail: isGoogleAuthEnabled() ? "Available on the sign-in page." : "Requires Supabase Auth with the Google provider." },
        { name: "File storage", configured: isSupabaseStorageEnabled(), detail: isSupabaseStorageEnabled() ? "Files are stored in Supabase Storage." : "Files are stored on the local server disk (development)." },
        { name: "Stripe billing", configured: isStripeEnabled(), detail: isStripeEnabled() ? "Checkout and billing portal are active." : "Development billing — plans change without payment." },
        { name: "Email delivery", configured: Boolean(process.env.RESEND_API_KEY), detail: process.env.RESEND_API_KEY ? "Emails are sent through Resend." : "Emails are logged to the server console and links are shown in the app." },
      ];
      const providers = providerStatus();
      return (
        <Section title="Integrations" description="Every integration has a working fallback, so the app stays usable without credentials.">
          <ul className="divide-y rounded-xl border bg-white">
            {core.map((c) => <StatusRow key={c.name} name={c.name} configured={c.configured} detail={c.detail} />)}
          </ul>
          <h3 className="pt-2 font-semibold text-navy">Data providers</h3>
          <ul className="divide-y rounded-xl border bg-white">
            {providers.map((p) => <StatusRow key={p.key} name={`${p.name} (${p.kind})`} configured={p.configured} detail={p.description} />)}
          </ul>
        </Section>
      );
    }

    case "security":
      return (
        <Section title="Security" description="Password and session settings.">
          <PasswordForm local={!isSupabaseAuthEnabled()} />
          <p className="text-sm text-muted-foreground">Sessions expire after 30 days. Signing out on this device clears your session cookie.</p>
        </Section>
      );

    case "data":
      return (
        <Section title="Data & privacy" description="Your company data is private to your company. Nothing is shared unless you opt in.">
          <DataContributionToggle optIn={ctx.settings.dataContributionOptIn} canEdit={admin} />
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><a href="/api/catalog/export">Export company costs (CSV)</a></Button>
          </div>
        </Section>
      );
  }
  notFound();
}

function StatusRow({ name, configured, detail }: { name: string; configured: boolean; detail: string }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3 text-sm">
      {configured ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
      <div className="min-w-0 flex-1">
        <div className="font-medium">{name} <span className={configured ? "text-xs font-semibold text-success" : "text-xs font-semibold text-muted-foreground"}>{configured ? "Connected" : "Fallback active"}</span></div>
        <div className="text-muted-foreground">{detail}</div>
      </div>
    </li>
  );
}
