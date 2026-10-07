import type Stripe from "stripe";
import { isStripeEnabled } from "@/lib/config";
import { withService } from "@/lib/db";
import { mapStripeStatus, periodEnd, planForPriceId, stripe } from "@/lib/billing/stripe";

/** Stripe webhook: keeps `subscriptions` in sync. Signature-verified; no-op when Stripe is not configured. */
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!isStripeEnabled() || !secret) return new Response("Stripe not configured", { status: 404 });
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response("Missing signature", { status: 400 });
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(await request.text(), signature, secret);
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const s = event.data.object;
    const companyId = s.client_reference_id ?? s.metadata?.companyId;
    if (companyId && typeof s.subscription === "string") {
      const sub = await stripe().subscriptions.retrieve(s.subscription);
      await upsert(companyId, sub, typeof s.customer === "string" ? s.customer : null);
    }
  } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.created" || event.type === "customer.subscription.deleted") {
    const sub = event.data.object;
    const companyId = sub.metadata?.companyId;
    if (companyId) await upsert(companyId, sub, typeof sub.customer === "string" ? sub.customer : null);
  }
  return Response.json({ received: true });
}

async function upsert(companyId: string, sub: Stripe.Subscription, customerId: string | null) {
  const mapped = planForPriceId(sub.items.data[0]?.price.id ?? "");
  if (!mapped) return;
  const status = mapStripeStatus(sub.status);
  await withService((tx) => tx`
    insert into subscriptions (company_id, plan, status, provider, billing_interval, stripe_customer_id, stripe_subscription_id, current_period_end, cancel_at_period_end)
    values (${companyId}, ${mapped.plan}, ${status}, 'STRIPE', ${mapped.interval}, ${customerId}, ${sub.id}, ${periodEnd(sub)}, ${sub.cancel_at_period_end})
    on conflict (company_id) do update set plan = excluded.plan, status = excluded.status, provider = 'STRIPE', billing_interval = excluded.billing_interval,
      stripe_customer_id = coalesce(excluded.stripe_customer_id, subscriptions.stripe_customer_id), stripe_subscription_id = excluded.stripe_subscription_id,
      current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end, updated_at = now()`);
}
