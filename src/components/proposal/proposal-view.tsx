import type { ProposalDocument } from "@/lib/data/proposal-document";
import { date, money } from "@/lib/format";

/** Customer-facing proposal. Only shows scope, price, options and terms — never internal cost data. */
export function ProposalView({ doc, children }: { doc: ProposalDocument; children?: React.ReactNode }) {
  const accent = /^#[0-9a-f]{6}$/i.test(doc.company.accentColor) ? doc.company.accentColor : "#F5B700";
  return (
    <article className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      <header className="border-b-4 px-5 py-6 sm:px-8" style={{ borderColor: accent }}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            {doc.company.logoDataUri && (
              // eslint-disable-next-line @next/next/no-img-element -- data URI logo
              <img src={doc.company.logoDataUri} alt={`${doc.company.name} logo`} className="mb-2 h-12 w-auto object-contain" />
            )}
            <div className="font-display text-xl font-extrabold text-navy">{doc.company.name}</div>
            <div className="text-sm text-muted-foreground">
              {doc.company.address && <div>{doc.company.address}</div>}
              <div>{[doc.company.phone, doc.company.email, doc.company.website].filter(Boolean).join(" · ")}</div>
              {doc.company.licenseNumber && <div>License #{doc.company.licenseNumber}</div>}
            </div>
          </div>
          <div className="text-sm sm:text-right">
            <div className="text-xs font-bold tracking-[0.3em] text-navy">PROPOSAL</div>
            <div className="text-muted-foreground">No. {doc.number}</div>
            <div className="text-muted-foreground">Date: {date(doc.sentAt ?? doc.createdAt)}</div>
            {doc.validUntil && <div className="text-muted-foreground">Valid until: {date(doc.validUntil)}</div>}
          </div>
        </div>
      </header>
      <div className="space-y-8 px-5 py-6 sm:px-8">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-navy sm:text-3xl">{doc.title}</h1>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-steel/60 p-3">
              <div className="text-[11px] font-semibold tracking-widest text-muted-foreground uppercase">Prepared for</div>
              <div className="font-semibold">{doc.client?.name ?? "Customer"}</div>
              {doc.client?.email && <div className="text-sm text-muted-foreground">{doc.client.email}</div>}
            </div>
            <div className="rounded-xl bg-steel/60 p-3">
              <div className="text-[11px] font-semibold tracking-widest text-muted-foreground uppercase">Project address</div>
              <div>{doc.projectAddress ?? doc.projectName}</div>
            </div>
          </div>
          {doc.introMessage && <p className="mt-4 whitespace-pre-wrap text-muted-foreground">{doc.introMessage}</p>}
        </div>

        <section>
          <h2 className="mb-3 text-xs font-bold tracking-[0.2em] text-navy uppercase">Scope of work</h2>
          <div className="space-y-5">
            {doc.sections.map((s, i) => (
              <div key={i}>
                <div className="mb-1 flex items-center justify-between">
                  <h3 className="font-semibold">{s.name}</h3>
                  {doc.showLinePrices && <span className="text-sm font-semibold tabular">{money(s.total)}</span>}
                </div>
                <ul className="divide-y rounded-xl border">
                  {s.items.map((it, k) => (
                    <li key={k} className="flex items-start justify-between gap-4 px-4 py-3">
                      <div>
                        <div className="font-medium">{it.name}</div>
                        {it.description && <div className="text-sm text-muted-foreground">{it.description}</div>}
                      </div>
                      {doc.showLinePrices && it.price !== null && <div className="shrink-0 text-sm tabular">{money(it.price)}</div>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {children}

        {doc.options.length === 0 && (
          <div className="flex items-center justify-between rounded-2xl bg-navy p-5 text-white">
            <div>
              <div className="text-xs font-semibold tracking-[0.2em] text-white/70 uppercase">Total</div>
              {doc.tax > 0 && <div className="text-xs text-white/60">Includes tax {money(doc.tax)}</div>}
            </div>
            <div className="font-display text-3xl font-extrabold tabular">{money(doc.total)}</div>
          </div>
        )}

        {doc.allowances && (
          <section>
            <h2 className="mb-2 text-xs font-bold tracking-[0.2em] text-navy uppercase">Allowances</h2>
            <p className="text-sm whitespace-pre-wrap text-muted-foreground">{doc.allowances}</p>
          </section>
        )}
        {doc.exclusions && (
          <section>
            <h2 className="mb-2 text-xs font-bold tracking-[0.2em] text-navy uppercase">Exclusions</h2>
            <p className="text-sm whitespace-pre-wrap text-muted-foreground">{doc.exclusions}</p>
          </section>
        )}
        {doc.paymentSchedule.length > 0 && (
          <section>
            <h2 className="mb-2 text-xs font-bold tracking-[0.2em] text-navy uppercase">Payment schedule</h2>
            <ul className="divide-y rounded-xl border text-sm">
              {doc.paymentSchedule.map((p, i) => (
                <li key={i} className="flex justify-between px-4 py-2.5">
                  <span>{p.label}</span>
                  <span className="tabular">{p.percent}%</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {doc.terms && (
          <section>
            <h2 className="mb-2 text-xs font-bold tracking-[0.2em] text-navy uppercase">Terms & conditions</h2>
            <p className="text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground">{doc.terms}</p>
          </section>
        )}
        {doc.company.footer && <p className="border-t pt-4 text-center text-xs text-muted-foreground">{doc.company.footer}</p>}
      </div>
    </article>
  );
}
