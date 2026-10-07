import "server-only";
import Stripe from "stripe";
import { isStripeEnabled } from "@/lib/config";
import type { BillingInterval, PlanKey } from "./plans";

/**
 * Stripe integration. Active only when STRIPE_SECRET_KEY and STRIPE_PRICE_IDS
 * are set; otherwise the app runs with development subscriptions (clearly
 * labeled in Settings → Subscription).
 *
 * STRIPE_PRICE_IDS is JSON: {"SOLO_MONTHLY":"price_…","SOLO_YEARLY":"price_…","PRO_MONTHLY":…}
 */
let client: Stripe | null = null;

export function stripe(): Stripe {
  if (!isStripeEnabled()) throw new Error("Stripe is not configured.");
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY!);
  return client;
}

function priceTable(): Record<string, string> {
  try {
    const parsed = JSON.parse(process.env.STRIPE_PRICE_IDS ?? "{}");
    return typeof parsed === "object" && parsed ? parsed : {};
  } catch {
    return {};
  }
}

export function priceIdFor(plan: PlanKey, interval: BillingInterval): string | null {
  return priceTable()[`${plan}_${interval}`] ?? null;
}

export function planForPriceId(priceId: string): { plan: PlanKey; interval: BillingInterval } | null {
  const entry = Object.entries(priceTable()).find(([, v]) => v === priceId);
  if (!entry) return null;
  const [plan, interval] = entry[0].split("_") as [PlanKey, BillingInterval];
  return { plan, interval };
}

export function mapStripeStatus(s: Stripe.Subscription.Status): "ACTIVE" | "TRIALING" | "PAST_DUE" | "CANCELED" | "INCOMPLETE" {
  switch (s) {
    case "active":
      return "ACTIVE";
    case "trialing":
      return "TRIALING";
    case "past_due":
    case "unpaid":
      return "PAST_DUE";
    case "canceled":
    case "incomplete_expired":
      return "CANCELED";
    default:
      return "INCOMPLETE";
  }
}

/** Period end lives on subscription items in current API versions; older versions keep it on the subscription. */
export function periodEnd(sub: Stripe.Subscription): Date | null {
  const item = sub.items?.data?.[0] as (Stripe.SubscriptionItem & { current_period_end?: number }) | undefined;
  const legacy = (sub as unknown as { current_period_end?: number }).current_period_end;
  const ts = item?.current_period_end ?? legacy;
  return ts ? new Date(ts * 1000) : null;
}
