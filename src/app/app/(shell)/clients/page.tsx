import type { Metadata } from "next";
import Link from "next/link";
import { Search, Users } from "lucide-react";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { NewClientButton } from "@/components/app/new-client-button";
import { requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { money } from "@/lib/format";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage({ searchParams }: PageProps<"/app/clients">) {
  const ctx = await requireCompany();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const page = Math.max(1, Number(sp.page) || 1);
  const like = `%${q.replace(/[%_]/g, "")}%`;
  const rows = await withTenant(ctx.user.id, (tx) => tx<{ id: string; name: string; email: string | null; phone: string | null; projectAddress: string | null; projects: number; quoted: number; accepted: number }[]>`
    select c.id, coalesce(nullif(trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), ''), c.company_name) as name, c.email, c.phone, c.project_address,
      (select count(*)::int from projects p where p.client_id = c.id) as projects,
      (select coalesce(sum(e.customer_price), 0) from estimates e join projects p on p.id = e.project_id where p.client_id = c.id and e.status not in ('DRAFT', 'READY')) as quoted,
      (select coalesce(sum(e.customer_price), 0) from estimates e join projects p on p.id = e.project_id where p.client_id = c.id and e.status in ('ACCEPTED', 'WON')) as accepted
    from clients c
    where c.company_id = ${ctx.company.id}
      and (${q} = '' or (coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '') || ' ' || coalesce(c.company_name, '') || ' ' || coalesce(c.email, '') || ' ' || coalesce(c.phone, '')) ilike ${like})
    order by c.created_at desc limit 51 offset ${(page - 1) * 50}`);
  return (
    <PageBody>
      <PageHeader title="Clients" description="Everyone you price work for." actions={<NewClientButton />} />
      <form className="relative max-w-md">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <input name="q" defaultValue={q} placeholder="Search name, email or phone" className="h-10 w-full rounded-lg border bg-white pr-3 pl-9 text-sm" />
      </form>
      {rows.length === 0 ? (
        <EmptyState icon={Users} title={q ? "No clients match" : "No clients yet"} description="Clients are created automatically when you build an estimate, or add one here." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.slice(0, 50).map((c) => (
            <Link key={c.id} href={`/app/clients/${c.id}`} className="rounded-2xl border bg-white p-4 transition-shadow hover:shadow-md">
              <div className="font-semibold text-navy">{c.name}</div>
              <div className="truncate text-sm text-muted-foreground">{[c.email, c.phone].filter(Boolean).join(" · ") || "No contact info"}</div>
              {c.projectAddress && <div className="truncate text-xs text-muted-foreground">{c.projectAddress}</div>}
              <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div><div className="text-muted-foreground">Projects</div><div className="font-semibold">{c.projects}</div></div>
                <div><div className="text-muted-foreground">Quoted</div><div className="font-semibold tabular">{money(c.quoted, { cents: false })}</div></div>
                <div><div className="text-muted-foreground">Accepted</div><div className="font-semibold tabular">{money(c.accepted, { cents: false })}</div></div>
              </div>
            </Link>
          ))}
        </div>
      )}
      <div className="flex justify-between text-sm">
        {page > 1 ? <Link href={`/app/clients?q=${encodeURIComponent(q)}&page=${page - 1}`} className="underline">← Previous</Link> : <span />}
        {rows.length > 50 && <Link href={`/app/clients?q=${encodeURIComponent(q)}&page=${page + 1}`} className="underline">Next →</Link>}
      </div>
    </PageBody>
  );
}
