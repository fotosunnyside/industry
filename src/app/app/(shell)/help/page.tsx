import type { Metadata } from "next";
import Link from "next/link";
import { Mail } from "lucide-react";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { DemoBadge } from "@/components/app/status-badge";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

export const metadata: Metadata = { title: "Help" };

const TOPICS: { title: string; items: { q: string; a: React.ReactNode }[] }[] = [
  {
    title: "Getting started",
    items: [
      { q: "How do I create my first estimate?", a: <>Choose <Link href="/app/new" className="underline">New Estimate</Link>, describe the job in plain words (or start from a template), confirm the scopes we found, then enter the measurements. Totals update as you type.</> },
      { q: "What does “MEASUREMENT REQUIRED” mean?", a: "A scope needs a quantity before it can be priced — for example square feet of roofing. Nothing is guessed: enter the measurement and the line prices immediately." },
      { q: "How do I send a proposal?", a: "From an estimate, choose Create proposal. You can offer Good / Better / Best options, edit terms and the payment schedule, then send a secure link. Customers can review, ask a question and accept with a typed signature." },
    ],
  },
  {
    title: "How pricing works",
    items: [
      { q: "Where do prices come from?", a: "Every price is selected by a fixed order: project overrides, your recorded actual costs, your saved costs, your recent supplier prices, verified local observations, regional reference, national reference — and only then demo data. Your own costs always beat reference data. Click any price to see exactly where it came from." },
      { q: "Does AI set my prices?", a: "No. AI (when enabled) only helps interpret a job description into scopes and measurements, and every suggestion must be confirmed by you. All math is done by the deterministic Cost Engine using stored prices and production rates." },
      { q: "What is DEMO data?", a: <><DemoBadge /> marks fictional sample pricing that ships with the app so you can explore it. It is never used for confidence or price ranges and should not be used to bid. Turn it off in Settings → Estimating Defaults once you&apos;ve saved your own costs.</> },
      { q: "What do “PRICE REQUIRED” and “PRODUCTIVITY REQUIRED” mean?", a: "There is no usable price (or labor production rate) for that item. Enter your own cost or rate — the estimate stays marked incomplete until you do, instead of using a made-up number." },
      { q: "Markup vs. gross margin?", a: "Markup adds a percentage on top of cost: $100 cost at 25% markup = $125. Gross margin is the share of the selling price that is profit: $100 cost at 25% margin = $133.33. Choose your method in Settings → Estimating Defaults; the estimate shows both numbers." },
      { q: "How is confidence calculated?", a: "Only from real stored observations: how many there are, how recent, how reliable the sources are, how close geographically, how much they agree, and whether they are verified. Demo data never counts. With too little data we say “Insufficient data” instead of pretending." },
      { q: "Why didn't my estimate change when catalog prices changed?", a: "Estimates are frozen snapshots so a sent price never shifts underneath you. Use “Update to latest catalog” on an estimate to see a line-by-line comparison first, then apply it if you want." },
    ],
  },
  {
    title: "Your data",
    items: [
      { q: "Who can see my costs?", a: "Only members of your company. Company data is protected by row-level security in the database. Industry reference data is shared; your saved costs, clients, estimates and files are not." },
      { q: "Can I export my data?", a: <>Yes — export your company cost layer from <Link href="/app/settings/data" className="underline">Settings → Data &amp; Privacy</Link> and any estimate as CSV or PDF.</> },
    ],
  },
];

export default function HelpPage() {
  return (
    <PageBody>
      <PageHeader title="Help" description="Short answers to the questions contractors ask most." />
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-6">
          {TOPICS.map((t) => (
            <section key={t.title} className="rounded-2xl border bg-white p-4 sm:p-5">
              <h2 className="mb-1 font-display text-lg font-bold text-navy">{t.title}</h2>
              <Accordion type="multiple">
                {t.items.map((i) => (
                  <AccordionItem key={i.q} value={i.q}>
                    <AccordionTrigger className="text-left">{i.q}</AccordionTrigger>
                    <AccordionContent className="text-sm leading-relaxed text-muted-foreground">{i.a}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </section>
          ))}
        </div>
        <aside className="space-y-4">
          <div className="rounded-2xl border bg-white p-4">
            <h2 className="font-semibold text-navy">Keyboard shortcuts</h2>
            <dl className="mt-2 space-y-1.5 text-sm">
              <div className="flex justify-between"><dt>Search everything</dt><dd><kbd className="rounded border bg-steel px-1.5 text-xs">⌘ K</kbd> / <kbd className="rounded border bg-steel px-1.5 text-xs">Ctrl K</kbd></dd></div>
            </dl>
          </div>
          <div className="rounded-2xl border bg-white p-4">
            <h2 className="font-semibold text-navy">Still stuck?</h2>
            <p className="mt-1 text-sm text-muted-foreground">Tell us what you were trying to do and we&apos;ll get back to you within one business day.</p>
            <a href="mailto:support@industryestimating.com" className="mt-3 inline-flex items-center gap-2 text-sm font-semibold underline"><Mail className="size-4" /> support@industryestimating.com</a>
          </div>
        </aside>
      </div>
    </PageBody>
  );
}
