import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { ClientForm } from "@/components/app/client-form";
import { canEdit, requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { clientName, date, money } from "@/lib/format";

export const metadata: Metadata = { title: "Client" };

export default async function ClientPage({ params }: PageProps<"/app/clients/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireCompany();
  const data = await withTenant(ctx.user.id, async (tx) => {
    const [client] = await tx<{ id: string; firstName: string | null; lastName: string | null; companyName: string | null; email: string | null; phone: string | null; projectAddress: string | null; billingAddress: string | null; notes: string | null }[]>`
      select id, first_name, last_name, company_name, email, phone, project_address, billing_address, notes from clients where id = ${id}`;
    if (!client) return null;
    const projects = await tx<{ id: string; name: string; status: string; createdAt: Date }[]>`select id, name, status, created_at from projects where client_id = ${id} order by created_at desc`;
    const estimates = await tx<{ id: string; title: string; estimateNumber: string; status: string; customerPrice: number; createdAt: Date }[]>`
      select e.id, e.title, e.estimate_number, e.status, e.customer_price, e.created_at from estimates e join projects p on p.id = e.project_id where p.client_id = ${id} order by e.created_at desc`;
    const proposals = await tx<{ id: string; proposalNumber: string; title: string; status: string; total: number }[]>`
      select id, proposal_number, title, status, total from proposals where client_id = ${id} order by created_at desc`;
    return { client, projects, estimates, proposals };
  });
  if (!data) notFound();
  const quoted = data.estimates.filter((e) => !["DRAFT", "READY"].includes(e.status)).reduce((a, e) => a + e.customerPrice, 0);
  const accepted = data.estimates.filter((e) => ["ACCEPTED", "WON"].includes(e.status)).reduce((a, e) => a + e.customerPrice, 0);
  return (
    <PageBody>
      <PageHeader
        eyebrow="Client"
        title={clientName(data.client)}
        description={[data.client.email, data.client.phone].filter(Boolean).join(" · ")}
        actions={<Button asChild variant="brand"><Link href={`/app/new?client=${id}`}><Plus /> New estimate</Link></Button>}
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Projects", String(data.projects.length)], ["Estimates", String(data.estimates.length)], ["Total Quoted", money(quoted, { cents: false })], ["Accepted Work", money(accepted, { cents: false })]].map(([l, v]) => (
          <div key={l} className="rounded-xl border bg-white p-4"><div className="text-xs text-muted-foreground">{l}</div><div className="font-display text-2xl font-extrabold text-navy tabular">{v}</div></div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <section className="rounded-2xl border bg-white p-4">
            <h2 className="mb-2 font-semibold">Projects</h2>
            {data.projects.length === 0 ? <p className="text-sm text-muted-foreground">No projects.</p> : (
              <ul className="divide-y">{data.projects.map((p) => (
                <li key={p.id}><Link href={`/app/projects/${p.id}`} className="flex items-center justify-between py-2 text-sm hover:underline"><span>{p.name}</span><StatusBadge status={p.status} /></Link></li>
              ))}</ul>
            )}
          </section>
          <section className="rounded-2xl border bg-white p-4">
            <h2 className="mb-2 font-semibold">Estimates</h2>
            {data.estimates.length === 0 ? <p className="text-sm text-muted-foreground">No estimates.</p> : (
              <ul className="divide-y">{data.estimates.map((e) => (
                <li key={e.id}><Link href={`/app/estimates/${e.id}`} className="flex items-center justify-between gap-2 py-2 text-sm"><span className="truncate">{e.estimateNumber} · {e.title}<span className="block text-xs text-muted-foreground">{date(e.createdAt)}</span></span><span className="flex items-center gap-2"><span className="tabular">{money(e.customerPrice, { cents: false })}</span><StatusBadge status={e.status} /></span></Link></li>
              ))}</ul>
            )}
          </section>
          <section className="rounded-2xl border bg-white p-4">
            <h2 className="mb-2 font-semibold">Proposals</h2>
            {data.proposals.length === 0 ? <p className="text-sm text-muted-foreground">No proposals.</p> : (
              <ul className="divide-y">{data.proposals.map((p) => (
                <li key={p.id}><Link href={`/app/proposals/${p.id}`} className="flex items-center justify-between py-2 text-sm"><span>{p.proposalNumber} · {p.title}</span><span className="flex items-center gap-2 tabular">{money(p.total, { cents: false })}<StatusBadge status={p.status} /></span></Link></li>
              ))}</ul>
            )}
          </section>
        </div>
        <section className="rounded-2xl border bg-white p-4">
          <h2 className="mb-3 font-semibold">Client details</h2>
          <ClientForm clientId={id} initial={data.client} disabled={!canEdit(ctx.role)} />
        </section>
      </div>
    </PageBody>
  );
}
