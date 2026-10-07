import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { loadDraft } from "@/lib/data/assemblies";
import { setAssemblyStatusAction } from "@/lib/actions/admin";
import { date } from "@/lib/format";
import { tradeLabel } from "@/lib/trades";
import { AssemblyTester } from "@/app/app/(shell)/assemblies/[id]/assembly-client";
import { ActionButton } from "../../admin-client";
import { AdminHeader, DataTable, Panel, Pill, STATUS_TONE } from "../../ui";

export const metadata = { title: "Assembly" };

const NEXT: Record<string, { status: string; label: string; variant?: "brand" | "outline" | "destructive" }[]> = {
  DRAFT: [{ status: "IN_REVIEW", label: "Submit for review", variant: "brand" }],
  IN_REVIEW: [{ status: "VERIFIED", label: "Mark verified", variant: "brand" }, { status: "DRAFT", label: "Send back to draft" }],
  VERIFIED: [{ status: "PUBLISHED", label: "Publish", variant: "brand" }, { status: "IN_REVIEW", label: "Back to review" }],
  PUBLISHED: [{ status: "DEPRECATED", label: "Deprecate", variant: "destructive" }],
  DEPRECATED: [{ status: "PUBLISHED", label: "Restore" }],
};

export default async function AdminAssembly({ params }: PageProps<"/admin/assemblies/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const user = await requirePlatformAdmin();
  const data = await withTenant(user.id, async (tx) => {
    const loaded = await loadDraft(tx, id);
    if (!loaded || loaded.meta.companyId) return null;
    const versions = await tx<{ id: string; version: number; status: string; isCurrent: boolean; createdAt: Date; publishedAt: Date | null }[]>`
      select id, version, status, is_current, created_at, published_at from assemblies where lineage_id = ${loaded.meta.lineageId} order by version desc`;
    const roles = await tx<{ id: string; name: string }[]>`select id, name from labor_roles where company_id is null`;
    const [usage] = await tx<{ estimates: number; companies: number }[]>`
      select count(*)::int as estimates, count(distinct company_id)::int as companies from estimate_assemblies where assembly_lineage_id = ${loaded.meta.lineageId}`;
    return { ...loaded, versions, roles, usage };
  });
  if (!data) notFound();
  const { draft: d, meta } = data;
  return (
    <div className="space-y-6">
      <div className="text-sm"><Link href="/admin/assemblies" className="text-muted-foreground hover:underline">← Assemblies</Link></div>
      <AdminHeader
        title={d.name}
        description={<>{d.code} · {tradeLabel(d.tradeKey)} · per {d.estimateUnit} · v{meta.version} · used in {data.usage.estimates} estimates by {data.usage.companies} companies</>}
        actions={
          <>
            <Pill tone={STATUS_TONE[meta.status]}>{meta.status.replace("_", " ")}</Pill>
            {meta.status !== "DEPRECATED" && <Button asChild variant="outline" size="sm"><Link href={`/admin/assemblies/${id}/edit`}><Pencil className="size-4" /> Edit</Link></Button>}
            {(NEXT[meta.status] ?? []).map((n) => (
              <ActionButton key={n.status} action={setAssemblyStatusAction.bind(null, id, n.status)} variant={n.variant ?? "outline"} success={`Status: ${n.status.replace("_", " ").toLowerCase()}`} confirmText={n.status === "DEPRECATED" ? "Deprecate this assembly? Companies will no longer be able to add it to new estimates." : undefined}>
                {n.label}
              </ActionButton>
            ))}
          </>
        }
      />
      {d.description && <p className="max-w-3xl text-sm text-muted-foreground">{d.description}</p>}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <DataTable head={["Component", "Type", "Quantity formula", "Unit", "Waste", "Item / labor"]} minWidth={760}>
            {d.components.map((c) => (
              <tr key={c.key}>
                <td className="px-3 py-2"><div className="font-medium">{c.name}</div><div className="text-xs text-muted-foreground">{c.key}{c.isOptional ? ` · optional (${c.defaultEnabled ? "on" : "off"})` : ""}</div></td>
                <td className="px-3 py-2 text-xs">{c.subAssemblyLineageId ? "nested" : c.costType.toLowerCase()}</td>
                <td className="px-3 py-2 font-mono text-xs">{c.quantityFormula}</td>
                <td className="px-3 py-2 text-xs">{c.unit}</td>
                <td className="px-3 py-2 text-xs">{c.costType === "MATERIAL" ? `${c.wastePercent}%` : "—"}</td>
                <td className="px-3 py-2 text-xs">
                  {c.subAssemblyLineageId ? c.subAssemblyName : c.costType === "LABOR"
                    ? <>{data.roles.find((r) => r.id === c.laborRoleId)?.name ?? "No role"}{c.unit !== "HR" && <span className={c.hoursPerUnit == null ? "font-semibold text-amber-700" : "text-muted-foreground"}> · {c.hoursPerUnit ?? "PRODUCTIVITY REQUIRED"}{c.hoursPerUnit != null ? ` hr/${c.unit}` : ""}</span>}</>
                    : c.costItemId ? <Link className="hover:underline" href={`/admin/items/${c.costItemId}`}>{c.costItemName}</Link> : <span className="font-semibold text-amber-700">PRICE REQUIRED — no item linked</span>}
                </td>
              </tr>
            ))}
          </DataTable>
          <Panel title="Measurements, formulas & modifiers">
            <ul className="space-y-1 text-sm">
              {d.inputs.map((i) => <li key={i.key}><code className="rounded bg-steel px-1 text-xs">{i.key}</code> {i.label} ({i.unit}){i.required ? "" : " · optional"}{i.key === d.primaryInput ? " · primary" : ""}</li>)}
              {d.derived.map((x) => <li key={x.key}><code className="rounded bg-steel px-1 text-xs">{x.key}</code> = <code className="text-xs">{x.formula}</code></li>)}
              {d.modifiers.map((m) => <li key={m.key}><strong>{m.label}:</strong> {m.options.map((o) => o.label).join(" · ")}</li>)}
            </ul>
          </Panel>
          <AssemblyTester draft={d} />
        </div>
        <Panel title="Versions" description="Estimates keep the version they were built with.">
          <ul className="divide-y text-sm">
            {data.versions.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-2 py-2">
                <Link href={`/admin/assemblies/${v.id}`} className={v.id === id ? "font-semibold text-navy" : "hover:underline"}>v{v.version}{v.isCurrent ? " · current" : ""}</Link>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">{date(v.publishedAt ?? v.createdAt)} <Pill tone={STATUS_TONE[v.status]}>{v.status.replace("_", " ")}</Pill></span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
