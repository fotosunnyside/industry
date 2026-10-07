import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageBody } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { canEdit, requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { clientName, date, money } from "@/lib/format";
import { ProjectStatusSelect, ActualsEditor, CostDocuments } from "./project-client";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectPage({ params }: PageProps<"/app/projects/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireCompany();
  const data = await withTenant(ctx.user.id, async (tx) => {
    const [project] = await tx<{ id: string; name: string; status: string; projectType: string | null; description: string | null; addressLine1: string | null; city: string | null; state: string | null; postalCode: string | null; clientId: string | null; createdAt: Date; completedAt: Date | null }[]>`
      select id, name, status, project_type, description, address_line1, city, state, postal_code, client_id, created_at, completed_at from projects where id = ${id}`;
    if (!project) return null;
    const [client] = project.clientId ? await tx<{ id: string; firstName: string | null; lastName: string | null; companyName: string | null; email: string | null; phone: string | null }[]>`select id, first_name, last_name, company_name, email, phone from clients where id = ${project.clientId}` : [];
    const estimates = await tx<{ id: string; estimateNumber: string; title: string; status: string; customerPrice: number; directCost: number; incompleteItems: number; createdAt: Date }[]>`
      select id, estimate_number, title, status, customer_price, direct_cost, incomplete_items, created_at from estimates where project_id = ${id} order by created_at desc`;
    const proposals = await tx<{ id: string; proposalNumber: string; status: string; total: number }[]>`select id, proposal_number, status, total from proposals where project_id = ${id} order by created_at desc`;
    const actuals = await tx<{ id: string; description: string; unit: string | null; assemblyCode: string | null; estimatedQuantity: number | null; actualQuantity: number | null; estimatedMaterial: number | null; actualMaterial: number | null; estimatedLaborHours: number | null; actualLaborHours: number | null; estimatedLaborCost: number | null; actualLaborCost: number | null; estimatedEquipment: number | null; actualEquipment: number | null; estimatedSubcontractor: number | null; actualSubcontractor: number | null; estimatedTotal: number | null; actualTotal: number | null; notes: string | null }[]>`
      select id, description, unit, assembly_code, estimated_quantity, actual_quantity, estimated_material, actual_material, estimated_labor_hours, actual_labor_hours,
             estimated_labor_cost, actual_labor_cost, estimated_equipment, actual_equipment, estimated_subcontractor, actual_subcontractor, estimated_total, actual_total, notes
      from historical_actual_costs where project_id = ${id} order by created_at`;
    const documents = await tx<{ id: string; fileId: string; documentType: string; vendor: string | null; amount: number | null; documentDate: string | null; fileName: string }[]>`
      select d.id, d.file_id, d.document_type, d.vendor, d.amount, d.document_date, f.file_name from uploaded_cost_documents d join uploaded_files f on f.id = d.file_id where d.project_id = ${id} order by d.created_at desc`;
    return { project, client: client ?? null, estimates, proposals, actuals, documents };
  });
  if (!data) notFound();
  const editable = canEdit(ctx.role);
  const p = data.project;
  const address = [p.addressLine1, p.city, p.state, p.postalCode].filter(Boolean).join(", ");
  return (
    <PageBody>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Project · {p.projectType ?? "Construction"}</div>
          <h1 className="font-display text-2xl font-extrabold text-navy sm:text-3xl">{p.name}</h1>
          <div className="mt-1 text-sm text-muted-foreground">
            {data.client ? <Link className="hover:underline" href={`/app/clients/${data.client.id}`}>{clientName(data.client)}</Link> : "No client"}
            {address && ` · ${address}`} · created {date(p.createdAt)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ProjectStatusSelect projectId={p.id} status={p.status} disabled={!editable} />
          <Button asChild variant="brand"><Link href={`/app/new?project=${p.id}`}><Plus /> New estimate</Link></Button>
        </div>
      </div>
      {p.description && <p className="rounded-xl border bg-white p-4 text-sm text-muted-foreground">“{p.description}”</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border bg-white p-4">
          <h2 className="mb-2 font-semibold">Estimates</h2>
          {data.estimates.length === 0 ? <p className="text-sm text-muted-foreground">No estimates yet.</p> : (
            <ul className="divide-y">
              {data.estimates.map((e) => (
                <li key={e.id}>
                  <Link href={`/app/estimates/${e.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-navy">{e.estimateNumber} · {e.title}</span>
                      <span className="text-xs text-muted-foreground">Direct {money(e.directCost, { cents: false })} · {date(e.createdAt)}{e.incompleteItems ? ` · ${e.incompleteItems} need info` : ""}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2"><span className="font-semibold tabular">{money(e.customerPrice, { cents: false })}</span><StatusBadge status={e.status} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-2xl border bg-white p-4">
          <h2 className="mb-2 font-semibold">Proposals</h2>
          {data.proposals.length === 0 ? <p className="text-sm text-muted-foreground">No proposals yet.</p> : (
            <ul className="divide-y">
              {data.proposals.map((pr) => (
                <li key={pr.id}><Link href={`/app/proposals/${pr.id}`} className="flex items-center justify-between py-2.5 text-sm"><span>{pr.proposalNumber}</span><span className="flex items-center gap-2 tabular">{money(pr.total, { cents: false })}<StatusBadge status={pr.status} /></span></Link></li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <ActualsEditor projectId={p.id} rows={data.actuals} canEdit={editable} hasEstimate={data.estimates.length > 0} status={p.status} />
      <CostDocuments projectId={p.id} docs={data.documents} actuals={data.actuals.map((a) => ({ id: a.id, description: a.description }))} canEdit={editable} />
    </PageBody>
  );
}
