export type PlanKey = "FREE" | "SOLO" | "PRO" | "COMPANY";
export type BillingInterval = "MONTHLY" | "YEARLY";

export interface PlanDef {
  key: PlanKey;
  name: string;
  monthly: number;
  yearlyPerMonth: number;
  tagline: string;
  features: string[];
  limits: {
    estimatesPerMonth: number | null;
    users: number | null;
  };
  entitlements: {
    customBranding: boolean;
    companyCatalog: boolean;
    reusableAssemblies: boolean;
    aiScope: boolean;
    planAnalysis: boolean;
    priceIntelligence: boolean;
    historicalInsights: boolean;
    estimateReview: boolean;
    team: boolean;
    advancedAnalytics: boolean;
  };
}

export const PLANS: Record<PlanKey, PlanDef> = {
  FREE: {
    key: "FREE",
    name: "Free",
    monthly: 0,
    yearlyPerMonth: 0,
    tagline: "Try Industry on real jobs.",
    features: ["3 estimates / month", "Basic templates", "Basic proposals"],
    limits: { estimatesPerMonth: 3, users: 1 },
    entitlements: {
      customBranding: false,
      companyCatalog: false,
      reusableAssemblies: false,
      aiScope: false,
      planAnalysis: false,
      priceIntelligence: false,
      historicalInsights: false,
      estimateReview: false,
      team: false,
      advancedAnalytics: false,
    },
  },
  SOLO: {
    key: "SOLO",
    name: "Solo",
    monthly: 29,
    yearlyPerMonth: 24,
    tagline: "For the owner-operator who prices every job.",
    features: ["Unlimited estimates", "Custom branding", "Company Cost Catalog", "Reusable assemblies", "Professional proposals"],
    limits: { estimatesPerMonth: null, users: 1 },
    entitlements: {
      customBranding: true,
      companyCatalog: true,
      reusableAssemblies: true,
      aiScope: false,
      planAnalysis: false,
      priceIntelligence: false,
      historicalInsights: false,
      estimateReview: false,
      team: false,
      advancedAnalytics: false,
    },
  },
  PRO: {
    key: "PRO",
    name: "Pro",
    monthly: 79,
    yearlyPerMonth: 66,
    tagline: "For contractors who want every number backed up.",
    features: [
      "Everything in Solo",
      "AI scope assistance",
      "Plan & document analysis",
      "Industry Price Intelligence",
      "Historical cost insights",
      "Estimate review",
    ],
    limits: { estimatesPerMonth: null, users: 1 },
    entitlements: {
      customBranding: true,
      companyCatalog: true,
      reusableAssemblies: true,
      aiScope: true,
      planAnalysis: true,
      priceIntelligence: true,
      historicalInsights: true,
      estimateReview: true,
      team: false,
      advancedAnalytics: false,
    },
  },
  COMPANY: {
    key: "COMPANY",
    name: "Company",
    monthly: 199,
    yearlyPerMonth: 166,
    tagline: "For estimating teams and growing GCs.",
    features: [
      "Everything in Pro",
      "Multiple users",
      "Roles and permissions",
      "Company-wide cost database",
      "Team estimating",
      "Advanced historical analytics",
      "Priority support",
    ],
    limits: { estimatesPerMonth: null, users: null },
    entitlements: {
      customBranding: true,
      companyCatalog: true,
      reusableAssemblies: true,
      aiScope: true,
      planAnalysis: true,
      priceIntelligence: true,
      historicalInsights: true,
      estimateReview: true,
      team: true,
      advancedAnalytics: true,
    },
  },
};

export const PLAN_ORDER: PlanKey[] = ["FREE", "SOLO", "PRO", "COMPANY"];

export interface SubscriptionState {
  plan: PlanKey;
  status: "ACTIVE" | "TRIALING" | "PAST_DUE" | "CANCELED" | "INCOMPLETE";
  billingInterval: BillingInterval;
  provider: "STRIPE" | "DEVELOPMENT";
  currentPeriodEnd: Date | null;
}

/** The plan whose entitlements actually apply right now. */
export function effectivePlan(sub: SubscriptionState | null, now = new Date()): PlanKey {
  if (!sub) return "FREE";
  if (sub.status === "CANCELED" || sub.status === "INCOMPLETE") return "FREE";
  if (sub.status === "TRIALING" && sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() < now.getTime()) return "FREE";
  return sub.plan;
}

export function entitlements(sub: SubscriptionState | null) {
  return PLANS[effectivePlan(sub)].entitlements;
}
