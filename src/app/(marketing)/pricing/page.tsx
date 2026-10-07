import type { Metadata } from "next";
import { PricingTable } from "@/components/marketing/pricing-table";

export const metadata: Metadata = { title: "Pricing" };

const FAQ = [
  ["Does AI set my prices?", "No. AI only helps interpret your description into construction scopes. Every price comes from your company costs, supplier data or clearly labeled reference/demo data — calculated by the deterministic Cost Engine."],
  ["What's the difference between markup and gross margin?", "On $10,000 of cost, a 20% markup sells for $12,000 while a 20% gross margin sells for $12,500. Industry supports both and labels which one each estimate uses."],
  ["Can I cancel anytime?", "Yes. Plans are month-to-month or yearly. Your estimates and company cost data stay yours and can be exported to CSV."],
  ["Is my pricing shared with other contractors?", "Never by default. Your company costs are private. A future anonymized contribution program will require your explicit opt-in."],
];

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="font-display text-4xl font-extrabold text-navy sm:text-5xl">Simple pricing for real contractors.</h1>
        <p className="mt-4 text-lg text-muted-foreground">Start free. Upgrade when Industry pays for itself — usually on the first job.</p>
      </div>
      <div className="mt-10">
        <PricingTable />
      </div>
      <div className="mx-auto mt-20 max-w-3xl">
        <h2 className="font-display text-2xl font-bold text-navy">Questions</h2>
        <dl className="mt-6 divide-y rounded-2xl border bg-white">
          {FAQ.map(([q, a]) => (
            <div key={q} className="p-5">
              <dt className="font-semibold">{q}</dt>
              <dd className="mt-1.5 text-sm text-muted-foreground">{a}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
