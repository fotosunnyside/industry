import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Camera, FileSearch, Mic, ScanLine, ShieldCheck, Smartphone, SquareCheckBig, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Product" };

const FLOW = ["What are you estimating?", "Describe job", "Confirm scope", "Enter / confirm measurements", "Review estimate", "Set margin", "Create proposal"];

export default function ProductPage() {
  return (
    <div>
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <p className="text-xs font-bold tracking-[0.25em] text-navy/70 uppercase">The product</p>
        <h1 className="mt-3 max-w-3xl font-display text-4xl font-extrabold text-navy sm:text-5xl">A sophisticated Cost Engine under an exceptionally simple interface.</h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
          Industry is obsessed with one thing: pricing the job. Scope → quantity → cost → price → proposal → actual cost. Done exceptionally well.
        </p>
        <ol className="mt-10 flex flex-wrap items-center gap-2 text-sm">
          {FLOW.map((s, i) => (
            <li key={s} className="flex items-center gap-2">
              <span className="rounded-full border bg-white px-3 py-1.5 font-medium">{s}</span>
              {i < FLOW.length - 1 && <ArrowRight className="size-4 text-muted-foreground" />}
            </li>
          ))}
        </ol>
      </section>
      <section className="border-y bg-steel/60">
        <div className="mx-auto grid max-w-7xl gap-4 px-4 py-16 sm:px-6 md:grid-cols-2 lg:grid-cols-3">
          {[
            { icon: Mic, t: "Speak the scope", b: "Browser speech-to-text fills in the description from the truck or the roof." },
            { icon: Camera, t: "Photo-to-scope", b: "Upload jobsite photos. With vision configured, Industry suggests possible observations — you confirm every one." },
            { icon: ScanLine, t: "Plans & scope documents", b: "Upload PDFs. Industry suggests scopes, and never claims takeoff quantities without a readable scale." },
            { icon: SquareCheckBig, t: "Review My Estimate", b: "Checks your scope against related assemblies and templates: \"Potential items to review\" — never \"you forgot\"." },
            { icon: FileSearch, t: "Explainable to the penny", b: "Why is this scope included? How was the quantity calculated? Which labor rate, productivity and catalog version? It's all recorded." },
            { icon: ShieldCheck, t: "Snapshots protect history", b: "Catalog updates never silently change an existing estimate. Update to latest only after you review the differences." },
            { icon: Workflow, t: "Actual vs. estimated", b: "Record actual quantities, hours and costs. Your company intelligence improves every future estimate." },
            { icon: Smartphone, t: "Built for the jobsite", b: "Expandable mobile estimate cards, big numbers and thumb-friendly controls. No shrunken spreadsheets." },
          ].map((f) => (
            <div key={f.t} className="rounded-2xl border bg-white p-6">
              <f.icon className="size-6 text-navy" />
              <h3 className="mt-3 text-lg font-bold text-navy">{f.t}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{f.b}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="grid gap-8 md:grid-cols-2">
          <div>
            <h2 className="font-display text-3xl font-extrabold text-navy">Cost vs. selling price. Never mixed.</h2>
            <p className="mt-3 text-muted-foreground">
              <strong>Cost</strong> is what performing the work costs you. <strong>Selling price</strong> is what you charge. <strong>Reference data</strong> is an outside observation used only for comparison. Industry keeps these separate everywhere — on screen, in exports and in proposals.
            </p>
          </div>
          <div className="rounded-2xl border bg-white p-6 font-mono text-sm leading-7">
            <div>Cost ........................ $10,000</div>
            <div>20% markup → selling price .. $12,000</div>
            <div>20% gross margin → price .... $12,500</div>
          </div>
        </div>
        <Button asChild size="lg" variant="brand" className="mt-10">
          <Link href="/sign-up">Start estimating free <ArrowRight /></Link>
        </Button>
      </section>
    </div>
  );
}
