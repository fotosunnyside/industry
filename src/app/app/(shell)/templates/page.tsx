import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { tradeLabel } from "@/lib/trades";
import { DeleteTemplateButton } from "./template-client";

export const metadata: Metadata = { title: "Templates" };

export default async function TemplatesPage() {
  const ctx = await requireCompany();
  const templates = await withTenant(ctx.user.id, (tx) => tx<{ id: string; name: string; description: string | null; tradeKey: string; isCompany: boolean; scopes: string[] }[]>`
    select t.id, t.name, t.description, t.trade_key, (t.company_id is not null) as is_company,
           coalesce(array_agg(i.assembly_code order by s.display_order, i.display_order) filter (where i.id is not null), '{}') as scopes
    from templates t left join template_sections s on s.template_id = t.id left join template_items i on i.template_section_id = s.id
    where t.company_id is null or t.company_id = ${ctx.company.id}
    group by t.id order by (t.company_id is not null) desc, (t.trade_key = any(${ctx.company.trades})) desc, t.display_order, t.name`);
  return (
    <PageBody>
      <PageHeader title="Templates" description="Start an estimate from a proven set of assemblies. Save any estimate as a company template from its menu." />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {templates.map((t) => (
          <div key={t.id} className="flex flex-col rounded-2xl border bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-steel px-2 py-0.5 text-xs font-semibold">{tradeLabel(t.tradeKey)}</span>
              <span className={`text-[10px] font-bold ${t.isCompany ? "text-navy" : "text-muted-foreground"}`}>{t.isCompany ? "COMPANY" : "INDUSTRY"}</span>
            </div>
            <h2 className="mt-2 font-semibold text-navy">{t.name}</h2>
            {t.description && <p className="text-sm text-muted-foreground">{t.description}</p>}
            <p className="mt-2 flex-1 text-xs text-muted-foreground">{t.scopes.length} scopes · {t.scopes.slice(0, 5).join(", ")}{t.scopes.length > 5 ? "…" : ""}</p>
            <div className="mt-3 flex gap-2">
              <Button asChild variant="brand" className="flex-1"><Link href={`/app/new?template=${t.id}`}>Use template <ArrowRight /></Link></Button>
              {t.isCompany && ctx.role !== "VIEWER" && <DeleteTemplateButton id={t.id} />}
            </div>
          </div>
        ))}
      </div>
    </PageBody>
  );
}
