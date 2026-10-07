import type { Metadata } from "next";
import Link from "next/link";
import { FolderKanban, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { PROJECT_STATUSES } from "@/lib/statuses";
import { date, money } from "@/lib/format";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage({ searchParams }: PageProps<"/app/projects">) {
  const ctx = await requireCompany();
  const sp = await searchParams;
  const status = typeof sp.status === "string" && (PROJECT_STATUSES as readonly string[]).includes(sp.status) ? sp.status : null;
  const page = Math.max(1, Number(sp.page) || 1);
  const { rows, counts } = await withTenant(ctx.user.id, async (tx) => {
    const rows = await tx<{ id: string; name: string; status: string; projectType: string | null; createdAt: Date; clientName: string | null; estimates: number; latestPrice: number | null; incomplete: number }[]>`
      select p.id, p.name, p.status, p.project_type, p.created_at,
             nullif(trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), '') as client_name,
             (select count(*)::int from estimates e where e.project_id = p.id) as estimates,
             (select e.customer_price from estimates e where e.project_id = p.id order by e.created_at desc limit 1) as latest_price,
             (select coalesce(sum(e.incomplete_items), 0)::int from estimates e where e.project_id = p.id and e.status in ('DRAFT', 'READY')) as incomplete
      from projects p left join clients c on c.id = p.client_id
      where p.company_id = ${ctx.company.id} and (${status}::text is null or p.status = ${status})
      order by p.updated_at desc limit 41 offset ${(page - 1) * 40}`;
    const counts = await tx<{ status: string; n: number }[]>`select status, count(*)::int as n from projects where company_id = ${ctx.company.id} group by status`;
    return { rows, counts };
  });
  const countOf = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
  return (
    <PageBody>
      <PageHeader title="Projects" description="From lead to completed — estimating stays the focus." actions={<Button asChild variant="brand"><Link href="/app/new"><Plus /> New estimate</Link></Button>} />
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1">
        <Link href="/app/projects" className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${!status ? "border-navy bg-navy text-white" : "bg-white"}`}>All</Link>
        {PROJECT_STATUSES.map((s) => (
          <Link key={s} href={`/app/projects?status=${s}`} className={`shrink-0 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap ${status === s ? "border-navy bg-navy text-white" : "bg-white"}`}>
            {s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())} <span className="opacity-60">{countOf(s)}</span>
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={FolderKanban} title="No projects here" description="Describe a job to create a project and its first estimate." action={<Button asChild variant="brand"><Link href="/app/new">What are you estimating?</Link></Button>} />
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-white">
          <ul className="divide-y">
            {rows.slice(0, 40).map((p) => (
              <li key={p.id}>
                <Link href={`/app/projects/${p.id}`} className="flex flex-col gap-1 px-4 py-3 hover:bg-steel/40 sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-navy">{p.name}</div>
                    <div className="text-xs text-muted-foreground">{p.clientName ?? "No client"} · {p.projectType ?? "Project"} · {date(p.createdAt)} · {p.estimates} estimate{p.estimates === 1 ? "" : "s"}</div>
                  </div>
                  {p.incomplete > 0 && <span className="text-xs font-semibold text-amber-700">{p.incomplete} item{p.incomplete > 1 ? "s" : ""} need info</span>}
                  <span className="font-semibold tabular">{p.latestPrice !== null ? money(p.latestPrice, { cents: false }) : "—"}</span>
                  <StatusBadge status={p.status} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex justify-between text-sm">
        {page > 1 ? <Link className="underline" href={`/app/projects?${status ? `status=${status}&` : ""}page=${page - 1}`}>← Previous</Link> : <span />}
        {rows.length > 40 && <Link className="underline" href={`/app/projects?${status ? `status=${status}&` : ""}page=${page + 1}`}>Next →</Link>}
      </div>
    </PageBody>
  );
}
