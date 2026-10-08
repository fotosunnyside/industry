import { LEGAL } from "@/lib/legal";

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      {!LEGAL.reviewed && (
        <p className="mb-8 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Draft pending legal review. Questions: {LEGAL.contactEmail}
        </p>
      )}
      <h1 className="font-display text-4xl font-extrabold text-navy sm:text-5xl">{title}</h1>
      <p className="mt-3 text-sm text-muted-foreground">Effective {LEGAL.effectiveDate}</p>
      <div className="mt-10 space-y-8 text-[15px] leading-7 text-foreground/90 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-navy [&_li]:ml-5 [&_li]:list-disc [&_p+p]:mt-3 [&_section]:space-y-3 [&_ul]:space-y-1.5">
        {children}
      </div>
    </div>
  );
}
