import Link from "next/link";
import {
  ArrowRight,
  BrickWall,
  Calculator,
  ClipboardCheck,
  DoorOpen,
  Fence,
  FileSignature,
  Hammer,
  HardHat,
  Home,
  Layers,
  LayoutGrid,
  MessageSquareText,
  Paintbrush,
  PlugZap,
  Ruler,
  ShieldCheck,
  SlidersHorizontal,
  Thermometer,
  Wrench,
  Grid3x3,
  Warehouse,
  SquareStack,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { HeroEstimator } from "@/components/marketing/hero-estimator";
import { EstimatePreview } from "@/components/marketing/estimate-preview";

const TRADES = [
  { label: "Roofing", icon: Home },
  { label: "Concrete", icon: SquareStack },
  { label: "Electrical", icon: PlugZap },
  { label: "Plumbing", icon: Wrench },
  { label: "HVAC", icon: Thermometer },
  { label: "Painting", icon: Paintbrush },
  { label: "Drywall", icon: Layers },
  { label: "Flooring", icon: LayoutGrid },
  { label: "Tile", icon: Grid3x3 },
  { label: "Fencing", icon: Fence },
  { label: "Windows & Doors", icon: DoorOpen },
  { label: "Carpentry", icon: Hammer },
  { label: "Remodeling", icon: BrickWall },
  { label: "General Contracting", icon: HardHat },
];

const STEPS = [
  { icon: MessageSquareText, title: "Describe the work.", body: "Type it, say it, or upload photos, plans or a scope document — the way you'd explain it to your crew." },
  { icon: ClipboardCheck, title: "Industry identifies applicable construction assemblies.", body: "Scope is matched to real assemblies — roof replacement, tile shower walls, 200A panel — not a guessed total." },
  { icon: Ruler, title: "Confirm measurements and scope.", body: "We show what we found and ask for anything missing. \"We need the approximate shower wall area.\"" },
  { icon: Calculator, title: "Industry calculates material, labor, equipment, and subcontractor costs.", body: "The deterministic Cost Engine computes quantities, waste, labor hours and costs — every number explained." },
  { icon: SlidersHorizontal, title: "Apply overhead and margin.", body: "Choose markup or target gross margin. They're different — Industry does the math correctly." },
  { icon: FileSignature, title: "Create a customer-ready proposal.", body: "Branded proposal with Good / Better / Best options, PDF, and online acceptance with signature." },
];

export default function HomePage() {
  return (
    <>
      <section className="relative overflow-hidden border-b">
        <div className="bg-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" aria-hidden />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:py-20">
          <div className="flex flex-col justify-center">
            <p className="text-xs font-bold tracking-[0.25em] text-navy/70 uppercase">
              <span className="mr-2 inline-block h-2 w-6 rounded-full bg-brand align-middle" />
              Construction estimating, simplified
            </p>
            <h1 className="mt-4 font-display text-4xl leading-[1.05] font-extrabold text-navy sm:text-5xl lg:text-6xl">
              Turn any construction project into a professional estimate in minutes.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
              Describe the job, upload plans, or start with a template. Industry Estimating builds the scope, organizes your costs, and turns the estimate into a professional proposal.
            </p>
            <div className="mt-8">
              <HeroEstimator />
            </div>
          </div>
          <div className="flex flex-col justify-center gap-4 lg:pl-6">
            <EstimatePreview />
            <div className="grid grid-cols-3 gap-3 text-center">
              {[
                ["214", "starter assemblies"],
                ["22", "construction divisions"],
                ["0", "AI-guessed prices"],
              ].map(([n, l]) => (
                <div key={l} className="rounded-xl border bg-white px-3 py-3">
                  <div className="font-display text-2xl font-extrabold text-navy">{n}</div>
                  <div className="text-xs text-muted-foreground">{l}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-20">
        <h2 className="font-display text-3xl font-extrabold text-navy sm:text-4xl">Built for people who price real work.</h2>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          From a one-truck fence company to a general contractor combining ten trades on a remodel — the same catalog, the same Cost Engine, your numbers.
        </p>
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
          {TRADES.map((t) => (
            <div key={t.label} className="group flex flex-col items-start gap-3 rounded-xl border bg-white p-4 transition-shadow hover:shadow-md">
              <span className="flex size-10 items-center justify-center rounded-lg bg-steel text-navy transition-colors group-hover:bg-brand">
                <t.icon className="size-5" />
              </span>
              <span className="text-sm font-semibold">{t.label}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y bg-steel/60">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-extrabold text-navy sm:text-4xl">From scope to price.</h2>
            <p className="mt-3 text-muted-foreground">
              AI helps understand your words. The Cost Engine does the math. Every quantity, rate and price is traceable to its source.
            </p>
          </div>
          <ol className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative rounded-2xl border bg-white p-6">
                <div className="flex items-center gap-3">
                  <span className="font-display text-sm font-extrabold text-brand-foreground">
                    <span className="inline-flex size-8 items-center justify-center rounded-full bg-brand">{i + 1}</span>
                  </span>
                  <s.icon className="size-5 text-navy/60" />
                </div>
                <h3 className="mt-4 text-lg font-bold text-navy">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-6 px-4 py-16 sm:px-6 md:grid-cols-3 lg:py-20">
        {[
          { icon: Calculator, title: "Industry Cost Engine", body: "Deterministic calculations: quantities, waste, labor hours, equipment, subcontractors, overhead, markup vs. margin, tax." },
          { icon: Warehouse, title: "Industry Cost Catalog", body: "Divisions → categories → assemblies → components → cost data. Your company layer overrides everything, privately." },
          { icon: ShieldCheck, title: "Industry Price Intelligence", body: "Compare your price only against data that actually exists — with provenance and an honest confidence label." },
        ].map((f) => (
          <div key={f.title} className="rounded-2xl border p-6">
            <f.icon className="size-6 text-navy" />
            <h3 className="mt-4 text-lg font-bold text-navy">{f.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
          </div>
        ))}
      </section>

      <section className="bg-navy">
        <div className="mx-auto flex max-w-7xl flex-col items-start gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="font-display text-3xl font-extrabold text-white">Tell us what you&apos;re building. We&apos;ll help you price the job.</h2>
            <p className="mt-2 text-white/70">Start free with 3 estimates a month. Upgrade when it pays for itself.</p>
          </div>
          <Button asChild size="lg" variant="brand">
            <Link href="/sign-up">
              Try Industry Free <ArrowRight />
            </Link>
          </Button>
        </div>
      </section>
    </>
  );
}
