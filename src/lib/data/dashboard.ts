import "server-only";
import { withTenant } from "@/lib/db";

export interface DashboardData {
  metrics: {
    estimatesThisMonth: number;
    totalQuoted: number;
    acceptedRevenue: number;
    averageEstimate: number | null;
    winRate: number | null;
    decided: number;
    activeProjects: number;
  };
  recentEstimates: { id: string; title: string; projectId: string; clientName: string | null; createdAt: Date; customerPrice: number; status: string; incompleteItems: number; usesDemoData: boolean }[];
  quickAssemblies: { code: string; name: string; tradeKey: string; usageCount: number }[];
  recentClients: { id: string; name: string; createdAt: Date; projects: number }[];
  activity: { id: string; summary: string; createdAt: Date; userName: string | null; entityType: string; entityId: string | null }[];
  alerts: { level: "info" | "warning"; title: string; detail: string; href: string }[];
}

export async function getDashboard(userId: string, companyId: string, trades: string[]): Promise<DashboardData> {
  return withTenant(userId, async (tx) => {
    const [m] = await tx<{
      estimatesThisMonth: number;
      totalQuoted: number;
      acceptedRevenue: number;
      averageEstimate: number | null;
      won: number;
      decided: number;
      activeProjects: number;
    }[]>`
      select
        (select count(*)::int from estimates where company_id = ${companyId} and created_at >= date_trunc('month', now())) as estimates_this_month,
        (select coalesce(sum(customer_price), 0) from estimates where company_id = ${companyId} and status not in ('DRAFT', 'READY') and created_at >= now() - interval '90 days') as total_quoted,
        (select coalesce(sum(customer_price), 0) from estimates where company_id = ${companyId} and status in ('ACCEPTED', 'WON') and updated_at >= now() - interval '90 days') as accepted_revenue,
        (select avg(customer_price) from estimates where company_id = ${companyId} and customer_price > 0 and created_at >= now() - interval '90 days') as average_estimate,
        (select count(*)::int from estimates where company_id = ${companyId} and status in ('ACCEPTED', 'WON') and updated_at >= now() - interval '90 days') as won,
        (select count(*)::int from estimates where company_id = ${companyId} and status in ('ACCEPTED', 'WON', 'DECLINED', 'LOST') and updated_at >= now() - interval '90 days') as decided,
        (select count(*)::int from projects where company_id = ${companyId} and status not in ('COMPLETED', 'LOST')) as active_projects`;

    const recentEstimates = await tx<DashboardData["recentEstimates"]>`
      select e.id, e.title, e.project_id, nullif(trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), '') as client_name,
             e.created_at, e.customer_price, e.status, e.incomplete_items, e.uses_demo_data
      from estimates e join projects p on p.id = e.project_id left join clients c on c.id = p.client_id
      where e.company_id = ${companyId} order by e.created_at desc limit 8`;

    let quickAssemblies: DashboardData["quickAssemblies"] = await tx<DashboardData["quickAssemblies"]>`
      select a.code, a.name, a.trade_key, ca.usage_count
      from company_assemblies ca
      join lateral (select code, name, trade_key from assemblies where lineage_id = ca.assembly_lineage_id order by version desc limit 1) a on true
      where ca.company_id = ${companyId}
      order by ca.is_favorite desc, ca.usage_count desc, ca.last_used_at desc nulls last limit 6`;
    if (quickAssemblies.length < 6) {
      const extra = await tx<DashboardData["quickAssemblies"]>`
        select code, name, trade_key, 0 as usage_count from assemblies
        where company_id is null and status = 'PUBLISHED' and is_current and (cardinality(${trades}::text[]) = 0 or trade_key = any(${trades}))
          and code <> all(${quickAssemblies.map((q) => q.code)})
        order by trade_key, code limit ${6 - quickAssemblies.length}`;
      quickAssemblies = [...quickAssemblies, ...extra];
    }

    const recentClients = await tx<DashboardData["recentClients"]>`
      select c.id, coalesce(nullif(trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), ''), c.company_name) as name, c.created_at,
             (select count(*)::int from projects p where p.client_id = c.id) as projects
      from clients c where c.company_id = ${companyId} order by c.created_at desc limit 5`;

    const activity = await tx<DashboardData["activity"]>`
      select a.id, a.summary, a.created_at, u.full_name as user_name, a.entity_type, a.entity_id
      from activity_log a left join users u on u.id = a.user_id
      where a.company_id = ${companyId} order by a.created_at desc limit 8`;

    const [a] = await tx<{ stale: number; incomplete: number; demoEstimates: number; noLaborRates: number; openQuestions: number }[]>`
      select
        (select count(*)::int from company_cost_items where company_id = ${companyId} and updated_at < now() - interval '180 days') as stale,
        (select count(*)::int from estimates where company_id = ${companyId} and incomplete_items > 0 and status in ('DRAFT', 'READY')) as incomplete,
        (select count(*)::int from estimates where company_id = ${companyId} and uses_demo_data and status in ('DRAFT', 'READY', 'SENT', 'VIEWED')) as demo_estimates,
        (select count(*)::int from company_labor_rates where company_id = ${companyId}) as no_labor_rates,
        (select count(*)::int from proposal_questions where company_id = ${companyId} and answered_at is null) as open_questions`;
    const alerts: DashboardData["alerts"] = [];
    if (a.stale > 0)
      alerts.push({ level: "warning", title: `${a.stale} company cost item${a.stale === 1 ? " has" : "s have"} not been updated in more than 180 days.`, detail: "Confirm current supplier pricing before your next bid.", href: "/app/catalog?view=company&stale=1" });
    if (a.incomplete > 0)
      alerts.push({ level: "warning", title: `${a.incomplete} draft estimate${a.incomplete === 1 ? " needs" : "s need"} prices, measurements or productivity.`, detail: "Items marked PRICE REQUIRED or MEASUREMENT REQUIRED are excluded from totals.", href: "/app/projects?status=ESTIMATING" });
    if (a.demoEstimates > 0)
      alerts.push({ level: "info", title: `${a.demoEstimates} open estimate${a.demoEstimates === 1 ? " uses" : "s use"} DEMO DATA pricing.`, detail: "Replace demo values with your company costs before sending.", href: "/app/catalog?view=company" });
    if (a.noLaborRates === 0)
      alerts.push({ level: "info", title: "Set your company labor rates.", detail: "Estimates currently use reference/demo labor rates, which are not your labor cost.", href: "/app/settings/labor" });
    if (a.openQuestions > 0)
      alerts.push({ level: "warning", title: `${a.openQuestions} unanswered customer question${a.openQuestions === 1 ? "" : "s"} on proposals.`, detail: "Customers asked questions from the proposal page.", href: "/app/proposals" });

    return {
      metrics: {
        estimatesThisMonth: m.estimatesThisMonth,
        totalQuoted: m.totalQuoted,
        acceptedRevenue: m.acceptedRevenue,
        averageEstimate: m.averageEstimate,
        winRate: m.decided > 0 ? (m.won / m.decided) * 100 : null,
        decided: m.decided,
        activeProjects: m.activeProjects,
      },
      recentEstimates,
      quickAssemblies,
      recentClients,
      activity,
      alerts,
    };
  });
}
