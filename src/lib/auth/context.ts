import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { withService } from "@/lib/db";
import { entitlements, effectivePlan, type SubscriptionState } from "@/lib/billing/plans";
import type { PricingSettings } from "@/lib/engine";
import { getSessionIdentity } from "./session";

export type Role = "OWNER" | "ADMIN" | "ESTIMATOR" | "VIEWER";

export interface CurrentUser {
  id: string;
  email: string;
  fullName: string | null;
  firstName: string;
  isPlatformAdmin: boolean;
}

export interface CompanySummary {
  id: string;
  name: string;
  role: Role;
}

export interface CompanySettingsRow {
  overheadPercent: number;
  pricingMethod: "MARKUP" | "MARGIN";
  markupPercent: number;
  marginPercent: number;
  taxPercent: number;
  taxBasis: "SELLING_PRICE" | "MATERIALS" | "NONE";
  allowDemoPricing: boolean;
  priceTierOrder: string[] | null;
  supplierMaxAgeDays: number;
  actualMaxAgeDays: number;
  proposalValidityDays: number;
  defaultPaymentSchedule: { label: string; percent: number }[];
  defaultExclusions: string | null;
  dataContributionOptIn: boolean;
}

export interface CompanyContext {
  user: CurrentUser;
  company: {
    id: string;
    name: string;
    postalCode: string | null;
    regionId: string | null;
    unitSystem: "imperial" | "metric";
    trades: string[];
    accentColor: string;
    logoFileId: string | null;
    onboardingCompletedAt: Date | null;
  };
  role: Role;
  companies: CompanySummary[];
  settings: CompanySettingsRow;
  subscription: SubscriptionState | null;
  plan: ReturnType<typeof effectivePlan>;
  can: ReturnType<typeof entitlements>;
}

export const ACTIVE_COMPANY_COOKIE = "ie_company";

/**
 * Loads the signed-in user. Auth lookups use the service connection because
 * they run before a tenant identity exists; all queries filter by the verified
 * session user id.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const identity = await getSessionIdentity();
  if (!identity) return null;
  return withService(async (tx) => {
    let [row] = await tx<{ id: string; email: string; fullName: string | null; isAdmin: boolean }[]>`
      select u.id, u.email, u.full_name, exists (select 1 from platform_admins pa where pa.user_id = u.id) as is_admin
      from users u where u.id = ${identity.userId}`;
    if (!row) {
      // Supabase Auth: first request after sign-up/OAuth — mirror the auth user.
      if (!identity.email) return null;
      [row] = await tx<{ id: string; email: string; fullName: string | null; isAdmin: boolean }[]>`
        insert into users (id, email, full_name) values (${identity.userId}, ${identity.email}, ${identity.name ?? null})
        on conflict (id) do update set email = excluded.email
        returning id, email, full_name, false as is_admin`;
    }
    const fullName = row.fullName;
    return {
      id: row.id,
      email: row.email,
      fullName,
      firstName: (fullName ?? row.email).split(/[\s@]/)[0],
      isPlatformAdmin: row.isAdmin,
    };
  });
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}

export const getCompanyContext = cache(async (): Promise<CompanyContext | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  const preferred = (await cookies()).get(ACTIVE_COMPANY_COOKIE)?.value ?? null;
  return withService(async (tx) => {
    const companies = await tx<CompanySummary[]>`
      select c.id, c.name, m.role from company_members m join companies c on c.id = m.company_id
      where m.user_id = ${user.id} order by m.created_at`;
    if (companies.length === 0) return null;
    const active = companies.find((c) => c.id === preferred) ?? companies[0];
    const [company] = await tx<CompanyContext["company"][]>`
      select id, name, postal_code, region_id, unit_system, trades, accent_color, logo_file_id, onboarding_completed_at
      from companies where id = ${active.id}`;
    const [settings] = await tx<CompanySettingsRow[]>`
      select overhead_percent, pricing_method, markup_percent, margin_percent, tax_percent, tax_basis, allow_demo_pricing,
             price_tier_order, supplier_max_age_days, actual_max_age_days, proposal_validity_days, default_payment_schedule,
             default_exclusions, data_contribution_opt_in
      from company_settings where company_id = ${active.id}`;
    const [sub] = await tx<SubscriptionState[]>`
      select plan, status, billing_interval, provider, current_period_end from subscriptions where company_id = ${active.id}`;
    return {
      user,
      company,
      role: active.role,
      companies,
      settings,
      subscription: sub ?? null,
      plan: effectivePlan(sub ?? null),
      can: entitlements(sub ?? null),
    };
  });
});

/** Requires a signed-in user who belongs to a company that finished onboarding. */
export async function requireCompany(opts: { allowIncompleteOnboarding?: boolean } = {}): Promise<CompanyContext> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const ctx = await getCompanyContext();
  if (!ctx) redirect("/app/onboarding");
  if (!opts.allowIncompleteOnboarding && !ctx.company.onboardingCompletedAt) redirect("/app/onboarding");
  return ctx;
}

export class AuthorizationError extends Error {
  constructor(message = "You don't have permission to do that.") {
    super(message);
    this.name = "AuthorizationError";
  }
}

const EDIT_ROLES: Role[] = ["OWNER", "ADMIN", "ESTIMATOR"];
const ADMIN_ROLES: Role[] = ["OWNER", "ADMIN"];

export function canEdit(role: Role): boolean {
  return EDIT_ROLES.includes(role);
}
export function canAdmin(role: Role): boolean {
  return ADMIN_ROLES.includes(role);
}

/** For server actions: returns the context or throws (never redirects mid-action). */
export async function requireEditor(): Promise<CompanyContext> {
  const ctx = await getCompanyContext();
  if (!ctx) throw new AuthorizationError("Please sign in.");
  if (!canEdit(ctx.role)) throw new AuthorizationError("Your role is view-only.");
  return ctx;
}

export async function requireCompanyAdmin(): Promise<CompanyContext> {
  const ctx = await getCompanyContext();
  if (!ctx) throw new AuthorizationError("Please sign in.");
  if (!canAdmin(ctx.role)) throw new AuthorizationError("Only company owners and admins can do that.");
  return ctx;
}

export async function requirePlatformAdmin(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in?next=/admin");
  if (!user.isPlatformAdmin) redirect("/app");
  return user;
}

export function pricingSettingsFrom(s: Pick<CompanySettingsRow, "overheadPercent" | "pricingMethod" | "markupPercent" | "marginPercent" | "taxPercent" | "taxBasis">): PricingSettings {
  return {
    overheadPercent: s.overheadPercent,
    pricingMethod: s.pricingMethod,
    markupPercent: s.markupPercent,
    marginPercent: s.marginPercent,
    taxPercent: s.taxPercent,
    taxBasis: s.taxBasis,
  };
}
