import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { withService } from "@/lib/db";
import { tradeLabel } from "@/lib/trades";

export const metadata: Metadata = { title: "Templates" };
export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  const templates = await withService((tx) =>
    tx<{ id: string; name: string; description: string | null; tradeKey: string; sampleDescription: string | null; scopes: string[] }[]>`
      select t.id, t.name, t.description, t.trade_key, t.sample_description,
             coalesce(array_agg(a.name order by s.display_order, i.display_order) filter (where a.name is not null), '{}') as scopes
      from templates t
      join template_sections s on s.template_id = t.id
      join template_items i on i.template_section_id = s.id
      left join lateral (select name from assemblies where code = i.assembly_code and company_id is null and status = 'PUBLISHED' order by version desc limit 1) a on true
      where t.company_id is null
      group by t.id order by t.display_order`,
  );
  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
      <h1 className="font-display text-4xl font-extrabold text-navy sm:text-5xl">Start from a template.</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted-foreground">Each template is a set of reusable construction assemblies. Enter your measurements and your costs do the rest.</p>
      <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {templates.map((t) => (
          <div key={t.id} className="flex flex-col rounded-2xl border bg-white p-6">
            <span className="w-fit rounded-full bg-steel px-2.5 py-1 text-xs font-semibold">{tradeLabel(t.tradeKey)}</span>
            <h2 className="mt-3 text-xl font-bold text-navy">{t.name}</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">{t.description}</p>
            <ul className="mt-4 flex-1 space-y-1 text-sm">
              {t.scopes.slice(0, 6).map((s, i) => (
                <li key={`${s}-${i}`} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand" />{s}</li>
              ))}
              {t.scopes.length > 6 && <li className="text-muted-foreground">+ {t.scopes.length - 6} more scopes</li>}
            </ul>
            <Button asChild variant="outline" className="mt-5">
              <Link href={`/app/new?template=${t.id}`}>Use template <ArrowRight /></Link>
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
