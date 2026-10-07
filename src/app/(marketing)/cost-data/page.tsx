import type { Metadata } from "next";
import { Database, FileCheck2, History, Lock, Scale, Users } from "lucide-react";

export const metadata: Metadata = { title: "Cost Data" };

const SOURCES = [
  "Manufacturer technical specifications & product documentation",
  "Supplier data and permitted retailer data",
  "Public labor and construction datasets (reference only)",
  "Contractor-entered costs, supplier and subcontractor quotes",
  "Purchase orders, invoices and completed project actuals",
  "Future licensed providers",
];

const TIERS = ["Project override", "Company actual cost", "Company saved cost", "Recent company supplier data", "Verified local observations", "Regional reference", "National reference", "Demo fallback"];

export default function CostDataPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
      <p className="text-xs font-bold tracking-[0.25em] text-navy/70 uppercase">Industry Cost Catalog</p>
      <h1 className="mt-3 max-w-3xl font-display text-4xl font-extrabold text-navy sm:text-5xl">Our own construction cost dataset — with provenance on every number.</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
        Industry does not copy, scrape or reverse-engineer proprietary estimating databases. We build structural assemblies and collect legitimate price observations, and your company layer always comes first.
      </p>
      <div className="mt-12 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border p-6">
          <Database className="size-6 text-navy" />
          <h2 className="mt-3 text-xl font-bold text-navy">Where data comes from</h2>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            {SOURCES.map((s) => (
              <li key={s} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand" />{s}</li>
            ))}
          </ul>
          <p className="mt-4 text-sm">Every observation stores source, source type, URL, publication/effective/retrieved dates, license notes and verification status.</p>
        </div>
        <div className="rounded-2xl border p-6">
          <Scale className="size-6 text-navy" />
          <h2 className="mt-3 text-xl font-bold text-navy">How a price is selected</h2>
          <ol className="mt-3 space-y-1.5 text-sm">
            {TIERS.map((t, i) => (
              <li key={t} className="flex items-center gap-3">
                <span className="flex size-6 items-center justify-center rounded-full bg-steel text-xs font-bold">{i + 1}</span>
                {t}
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-muted-foreground">Specificity, recency, geography, source reliability, sample count and verification decide between candidates — and generic references never silently override your company costs.</p>
        </div>
        <div className="rounded-2xl border p-6">
          <FileCheck2 className="size-6 text-navy" />
          <h2 className="mt-3 text-xl font-bold text-navy">Honest confidence</h2>
          <p className="mt-2 text-sm text-muted-foreground">HIGH, MEDIUM, LIMITED or INSUFFICIENT DATA — computed from real stored observations only. We never fabricate observation counts or regional ranges. Missing data says <strong>PRICE REQUIRED</strong>.</p>
        </div>
        <div className="rounded-2xl border p-6">
          <History className="size-6 text-navy" />
          <h2 className="mt-3 text-xl font-bold text-navy">History is never overwritten</h2>
          <p className="mt-2 text-sm text-muted-foreground">Price observations are append-only. See price over time, company cost vs. reference, and supplier observations side by side.</p>
        </div>
        <div className="rounded-2xl border p-6">
          <Lock className="size-6 text-navy" />
          <h2 className="mt-3 text-xl font-bold text-navy">Your costs stay yours</h2>
          <p className="mt-2 text-sm text-muted-foreground">Company costs and actuals are protected by row-level security. Nothing is contributed to broader datasets without your explicit permission.</p>
        </div>
        <div className="rounded-2xl border p-6">
          <Users className="size-6 text-navy" />
          <h2 className="mt-3 text-xl font-bold text-navy">The data flywheel</h2>
          <p className="mt-2 text-sm text-muted-foreground">Sources → ingestion → normalization → review → catalog → assemblies → estimates → completed projects → actual costs → better future estimates.</p>
        </div>
      </div>
    </div>
  );
}
