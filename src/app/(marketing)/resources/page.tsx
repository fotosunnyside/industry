import type { Metadata } from "next";

export const metadata: Metadata = { title: "Resources" };

export default function ResourcesPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="font-display text-4xl font-extrabold text-navy sm:text-5xl">Estimating resources</h1>
      <p className="mt-3 text-lg text-muted-foreground">Practical guides for pricing construction work with confidence.</p>
      <article id="markup-vs-margin" className="mt-12 scroll-mt-24">
        <h2 className="font-display text-2xl font-bold text-navy">Markup vs. gross margin</h2>
        <p className="mt-3 text-muted-foreground">Markup is a percentage of cost. Gross margin is a percentage of the selling price. They are not interchangeable.</p>
        <div className="mt-4 rounded-xl border bg-steel/50 p-5 font-mono text-sm leading-7">
          Selling price (markup) = cost × (1 + markup)<br />
          Selling price (margin) = cost ÷ (1 − margin)<br />
          $10,000 cost · 20% markup = $12,000 · 20% margin = $12,500
        </div>
        <p className="mt-3 text-muted-foreground">A 25% markup is a 20% gross margin. If you need a 20% margin to cover your business, pricing with a 20% markup leaves you 3.3 points short on every job.</p>
      </article>
      <article id="waste" className="mt-12 scroll-mt-24">
        <h2 className="font-display text-2xl font-bold text-navy">Waste belongs to materials</h2>
        <p className="mt-3 text-muted-foreground">A 2,100 SF roof is 21 squares. With 10% shingle waste you buy for 23.1 squares — but your crew still installs 21. Industry applies waste to material quantities only, unless an assembly explicitly says otherwise.</p>
      </article>
      <article id="concrete" className="mt-12 scroll-mt-24">
        <h2 className="font-display text-2xl font-bold text-navy">Concrete volume</h2>
        <p className="mt-3 text-muted-foreground">1,000 SF × (4 ÷ 12) ÷ 27 ≈ 12.35 CY theoretical volume. Apply your waste allowance afterward for subgrade variation and spillage.</p>
      </article>
      <article id="data" className="mt-12 scroll-mt-24">
        <h2 className="font-display text-2xl font-bold text-navy">Where Industry&apos;s data comes from</h2>
        <p className="mt-3 text-muted-foreground">Industry develops its own construction cost dataset from legitimate sources with full provenance — manufacturers, suppliers, public datasets, contractor quotes, invoices and completed project actuals. Demo values in a new account are fictional and labeled DEMO DATA; replace them with your own costs before bidding.</p>
      </article>
      <article id="productivity" className="mt-12 scroll-mt-24">
        <h2 className="font-display text-2xl font-bold text-navy">Labor rate vs. productivity</h2>
        <p className="mt-3 text-muted-foreground">Labor rate is what an hour costs you (wage + payroll burden + workers comp + benefits). Productivity is how many hours a unit of work takes. Track actual hours on completed jobs and Industry will show your company&apos;s actual productivity next to the reference.</p>
      </article>
    </div>
  );
}
