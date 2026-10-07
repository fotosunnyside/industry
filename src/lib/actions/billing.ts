"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCompanyAdmin } from "@/lib/auth/context";
import { config, isStripeEnabled } from "@/lib/config";
import { withService } from "@/lib/db";
import { priceIdFor, stripe } from "@/lib/billing/stripe";
import { run, UserError, type ActionResult } from "./helpers";

/** Starts Stripe Checkout for a plan. Returns the hosted checkout URL. */
export async function startCheckoutAction(plan: string, interval: string): Promise<ActionResult<{ url: string }>> {
  return run(async () => {
    const ctx = await requireCompanyAdmin();
    if (!isStripeEnabled()) throw new UserError("Stripe isn't configured in this environment.");
    const p = z.enum(["SOLO", "PRO", "COMPANY"]).parse(plan);
    const i = z.enum(["MONTHLY", "YEARLY"]).parse(interval);
    const price = priceIdFor(p, i);
    if (!price) throw new UserError("No Stripe price is configured for that plan.");
    const [sub] = await withService((tx) => tx<{ stripeCustomerId: string | null }[]>`select stripe_customer_id from subscriptions where company_id = ${ctx.company.id}`);
    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price, quantity: 1 }],
      customer: sub?.stripeCustomerId ?? undefined,
      customer_email: sub?.stripeCustomerId ? undefined : ctx.user.email,
      client_reference_id: ctx.company.id,
      metadata: { companyId: ctx.company.id },
      subscription_data: { metadata: { companyId: ctx.company.id } },
      success_url: `${config.appUrl}/app/settings/subscription?checkout=success`,
      cancel_url: `${config.appUrl}/app/settings/subscription?checkout=canceled`,
    });
    if (!session.url) throw new UserError("Stripe did not return a checkout link.");
    return { url: session.url };
  });
}

export async function openBillingPortalAction(): Promise<void> {
  const ctx = await requireCompanyAdmin();
  if (!isStripeEnabled()) redirect("/app/settings/subscription");
  const [sub] = await withService((tx) => tx<{ stripeCustomerId: string | null }[]>`select stripe_customer_id from subscriptions where company_id = ${ctx.company.id}`);
  if (!sub?.stripeCustomerId) redirect("/app/settings/subscription");
  const portal = await stripe().billingPortal.sessions.create({ customer: sub.stripeCustomerId, return_url: `${config.appUrl}/app/settings/subscription` });
  redirect(portal.url);
}
