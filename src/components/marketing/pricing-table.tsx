"use client";

import Link from "next/link";
import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PLANS, PLAN_ORDER } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

export function PricingTable({ ctaHref = "/sign-up" }: { ctaHref?: string }) {
  const [yearly, setYearly] = useState(false);
  return (
    <div>
      <div className="mx-auto flex w-fit items-center gap-1 rounded-full border bg-white p-1" role="radiogroup" aria-label="Billing interval">
        {[
          [false, "Monthly"],
          [true, "Yearly · save ~16%"],
        ].map(([v, label]) => (
          <button
            key={String(v)}
            role="radio"
            aria-checked={yearly === v}
            onClick={() => setYearly(v as boolean)}
            className={cn("rounded-full px-4 py-2 text-sm font-medium transition-colors", yearly === v ? "bg-navy text-white" : "text-muted-foreground hover:text-foreground")}
          >
            {label as string}
          </button>
        ))}
      </div>
      <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {PLAN_ORDER.map((key) => {
          const p = PLANS[key];
          const price = yearly ? p.yearlyPerMonth : p.monthly;
          const featured = key === "PRO";
          return (
            <div key={key} className={cn("relative flex flex-col rounded-2xl border bg-white p-6", featured && "border-navy shadow-xl ring-2 ring-brand")}>
              {featured && <span className="absolute -top-3 left-6 rounded-full bg-brand px-3 py-1 text-xs font-bold text-brand-foreground">Most popular</span>}
              <div className="text-sm font-bold tracking-widest text-muted-foreground uppercase">{p.name}</div>
              <div className="mt-3 flex items-end gap-1">
                <span className="font-display text-4xl font-extrabold text-navy">${price}</span>
                <span className="pb-1 text-sm text-muted-foreground">/month</span>
              </div>
              <div className="mt-1 h-5 text-xs text-muted-foreground">{yearly && p.monthly > 0 ? `Billed yearly ($${p.yearlyPerMonth * 12}/yr)` : ""}</div>
              <p className="mt-3 text-sm text-muted-foreground">{p.tagline}</p>
              <ul className="mt-5 flex-1 space-y-2.5 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-success" /> {f}
                  </li>
                ))}
              </ul>
              <Button asChild className="mt-6 w-full" variant={featured ? "brand" : "outline"} size="lg">
                <Link href={`${ctaHref}?plan=${key}&interval=${yearly ? "YEARLY" : "MONTHLY"}`}>{key === "FREE" ? "Start free" : `Choose ${p.name}`}</Link>
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
