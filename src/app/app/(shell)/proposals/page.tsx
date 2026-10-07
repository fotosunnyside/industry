import type { Metadata } from "next";
import Link from "next/link";
import { FileSignature, MessageCircleQuestion } from "lucide-react";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { date, money } from "@/lib/format";

export const metadata: Metadata = { title: "Proposals" };

export default async function ProposalsPage({ searchParams }: PageProps<"/app/proposals">) {
  const ctx = await requireCompany();
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : null;
  const rows = await withTenant(ctx.user.id, (tx) => tx<{ id: string; proposalNumber: string; title: string; status: string; total: number; createdAt: Date; sentAt: Date | null; clientName: string | null; questions: number }[]>`
    select p.id, p.proposal_number, p.title, p.status, p.total, p.created_at, p.sent_at,
           nullif(trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), '') as client_name,
           (select count(*)::int from proposal_questions q where q.proposal_id = p.id and q.answered_at is null) as questions
    from proposals p left join clients c on c.id = p.client_id
    where p.company_id = ${ctx.company.id} and (${status}::text is null or p.status = ${status})
    order by p.created_at desc limit 200`);
  const filters = ["ALL", "DRAFT", "SENT", "VIEWED", "ACCEPTED", "DECLINED"];
  return (
    <PageBody>
      <PageHeader title="Proposals" description="Customer-ready proposals with online acceptance." />
      <div className="flex flex-wrap gap-1.5">
        {filters.map((f) => (
          <Link key={f} href={f === "ALL" ? "/app/proposals" : `/app/proposals?status=${f}`} className={`rounded-full border px-3 py-1.5 text-sm ${(status ?? "ALL") === f ? "border-navy bg-navy text-white" : "bg-white"}`}>
            {f === "ALL" ? "All" : f.charAt(0) + f.slice(1).toLowerCase()}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={FileSignature} title="No proposals yet" description="Open an estimate and choose Create Proposal." />
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-white">
          <ul className="divide-y">
            {rows.map((p) => (
              <li key={p.id}>
                <Link href={`/app/proposals/${p.id}`} className="flex flex-col gap-1 px-4 py-3 hover:bg-steel/40 sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-navy">{p.title}</div>
                    <div className="text-xs text-muted-foreground">{p.proposalNumber} · {p.clientName ?? "No client"} · {p.sentAt ? `sent ${date(p.sentAt)}` : `created ${date(p.createdAt)}`}</div>
                  </div>
                  {p.questions > 0 && <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><MessageCircleQuestion className="size-3.5" /> {p.questions} question{p.questions > 1 ? "s" : ""}</span>}
                  <span className="font-semibold tabular">{money(p.total, { cents: false })}</span>
                  <StatusBadge status={p.status} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </PageBody>
  );
}
