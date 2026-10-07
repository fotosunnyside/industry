import type { Metadata } from "next";
import { PageBody } from "@/components/app/page-header";
import { requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { PLANS } from "@/lib/billing/plans";
import { isAiEnabled } from "@/lib/config";
import { NewEstimateFlow } from "./new-estimate-flow";

export const metadata: Metadata = { title: "New Estimate" };

export default async function NewEstimatePage({ searchParams }: PageProps<"/app/new">) {
  const ctx = await requireCompany();
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const data = await withTenant(ctx.user.id, async (tx) => {
    const templates = await tx<{ id: string; name: string; tradeKey: string; description: string | null; isCompany: boolean }[]>`
      select id, name, trade_key, description, (company_id is not null) as is_company from templates
      where company_id is null or company_id = ${ctx.company.id}
      order by (trade_key = any(${ctx.company.trades})) desc, (company_id is not null) desc, display_order, name`;
    const clients = await tx<{ id: string; name: string; address: string | null }[]>`
      select id, coalesce(nullif(trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), ''), company_name) as name, project_address as address
      from clients where company_id = ${ctx.company.id} order by created_at desc limit 200`;
    const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from estimates where company_id = ${ctx.company.id} and created_at >= date_trunc('month', now())`;
    let project: { id: string; name: string; clientId: string | null; description: string | null } | null = null;
    const pid = str(sp.project);
    if (pid && /^[0-9a-f-]{36}$/.test(pid)) {
      [project] = await tx<{ id: string; name: string; clientId: string | null; description: string | null }[]>`
        select id, name, client_id, description from projects where id = ${pid} and company_id = ${ctx.company.id}`;
    }
    return { templates, clients, usedThisMonth: n, project: project ?? null };
  });
  const limit = PLANS[ctx.plan].limits.estimatesPerMonth;
  return (
    <PageBody className="max-w-5xl">
      <NewEstimateFlow
        templates={data.templates}
        clients={data.clients}
        initial={{
          description: str(sp.d) ?? data.project?.description ?? "",
          templateId: str(sp.template),
          assemblyCode: str(sp.assembly),
          intent: str(sp.intent),
          clientId: str(sp.client) ?? data.project?.clientId ?? undefined,
          project: data.project,
        }}
        ai={{ configured: isAiEnabled(), entitled: ctx.can.aiScope }}
        limit={limit === null ? null : { limit, used: data.usedThisMonth }}
      />
    </PageBody>
  );
}
