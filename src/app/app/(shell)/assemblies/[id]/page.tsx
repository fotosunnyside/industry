import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { loadDraft } from "@/lib/data/assemblies";
import { tradeLabel } from "@/lib/trades";
import { AssemblyDetailActions, AssemblyTester } from "./assembly-client";

export const metadata: Metadata = { title: "Assembly" };

export default async function AssemblyPage({ params }: PageProps<"/app/assemblies/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireCompany();
  const data = await withTenant(ctx.user.id, async (tx) => {
    const loaded = await loadDraft(tx, id);
    if (!loaded) return null;
    const versions = await tx<{ id: string; version: number; status: string; createdAt: Date }[]>`
      select id, version, status, created_at from assemblies where lineage_id = ${loaded.meta.lineageId} order by version desc limit 10`;
    const [fav] = await tx<{ isFavorite: boolean }[]>`select is_favorite from company_assemblies where company_id = ${ctx.company.id} and assembly_lineage_id = ${loaded.meta.lineageId}`;
    const roles = await tx<{ id: string; name: string }[]>`select id, name from labor_roles`;
    return { ...loaded, versions, favorite: fav?.isFavorite ?? false, roles };
  });
  if (!data) notFound();
  const { draft: d, meta } = data;
  const isCompany = meta.companyId === ctx.company.id;
  return (
    <PageBody>
      <PageHeader
        eyebrow={<Link href="/app/assemblies" className="hover:underline">Assemblies</Link>}
        title={d.name}
        description={`${d.code} · ${tradeLabel(d.tradeKey)} · per ${d.estimateUnit} · v${meta.version} · ${isCompany ? "Company assembly" : "Industry assembly"}`}
        actions={<AssemblyDetailActions id={id} code={d.code} lineageId={meta.lineageId} isCompany={isCompany} favorite={data.favorite} canDuplicate={ctx.can.reusableAssemblies && ctx.role !== "VIEWER"} />}
      />
      {d.description && <p className="max-w-3xl text-muted-foreground">{d.description}</p>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <section tabIndex={0} aria-label="Components" className="overflow-x-auto rounded-2xl border bg-white">
            <div className="border-b px-4 py-3"><h2 className="font-semibold">Components</h2></div>
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-steel/60 text-left text-[11px] text-muted-foreground">
                <tr><th className="px-4 py-2">Component</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">Quantity formula</th><th className="px-4 py-2">Unit</th><th className="px-4 py-2 text-right">Waste</th><th className="px-4 py-2">Item / labor</th></tr>
              </thead>
              <tbody className="divide-y">
                {d.components.map((c) => (
                  <tr key={c.key}>
                    <td className="px-4 py-2.5"><div className="font-medium">{c.name}</div>{c.isOptional && <span className="text-xs text-muted-foreground">optional{c.defaultEnabled ? " (on)" : " (off)"}</span>}</td>
                    <td className="px-4 py-2.5 text-xs">{c.subAssemblyLineageId ? "nested" : c.costType.toLowerCase()}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{c.quantityFormula}</td>
                    <td className="px-4 py-2.5 text-xs">{c.unit}</td>
                    <td className="px-4 py-2.5 text-right text-xs">{c.costType === "MATERIAL" ? `${c.wastePercent}%` : "—"}</td>
                    <td className="px-4 py-2.5 text-xs">
                      {c.subAssemblyLineageId ? c.subAssemblyName : c.costType === "LABOR" ? <>{data.roles.find((r) => r.id === c.laborRoleId)?.name ?? "No role"}{c.unit !== "HR" && <span className="text-muted-foreground"> · {c.hoursPerUnit ?? "PRODUCTIVITY REQUIRED"}{c.hoursPerUnit !== null ? ` hr/${c.unit}` : ""}</span>}</> : c.costItemId ? <Link className="hover:underline" href={`/app/catalog/items/${c.costItemId}`}>{c.costItemName}</Link> : <span className="text-amber-700">No item — PRICE REQUIRED</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="rounded-2xl border bg-white p-4">
            <h2 className="font-semibold">Measurements & formulas</h2>
            <ul className="mt-2 space-y-1 text-sm">
              {d.inputs.map((i) => <li key={i.key}><code className="rounded bg-steel px-1 text-xs">{i.key}</code> {i.label} ({i.unit}){i.required ? "" : " · optional"}{i.defaultValue !== undefined && i.defaultValue !== null ? ` · default ${i.defaultValue}` : ""}{i.key === d.primaryInput ? " · primary" : ""}</li>)}
              {d.derived.map((x) => <li key={x.key}><code className="rounded bg-steel px-1 text-xs">{x.key}</code> = <code className="text-xs">{x.formula}</code> <span className="text-muted-foreground">({x.label})</span></li>)}
            </ul>
            {d.modifiers.length > 0 && (
              <>
                <h3 className="mt-4 text-sm font-semibold">Modifiers</h3>
                <ul className="mt-1 space-y-1 text-sm">
                  {d.modifiers.map((m) => (
                    <li key={m.key}><strong>{m.label}:</strong> {m.options.map((o) => `${o.label}${o.effects.length ? ` (${o.effects.map((e) => `${e.target.toLowerCase().replace(/_/g, " ")} ${e.operation === "MULTIPLY" ? "×" : "+"}${e.value}${e.componentKeys?.length ? ` on ${e.componentKeys.join(", ")}` : ""}`).join("; ")})` : ""}`).join(" · ")}</li>
                  ))}
                </ul>
              </>
            )}
          </section>
          <AssemblyTester draft={d} />
        </div>
        <aside className="space-y-4">
          <section className="rounded-2xl border bg-white p-4">
            <h2 className="text-sm font-semibold">Versions</h2>
            <ul className="mt-2 space-y-1 text-sm">
              {data.versions.map((v) => (
                <li key={v.id} className="flex items-center justify-between">
                  <Link href={`/app/assemblies/${v.id}`} className={v.id === id ? "font-semibold" : "hover:underline"}>v{v.version}</Link>
                  <StatusBadge status={v.status} />
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">Estimates keep the version they were built with. Newer versions are offered as an explicit, previewed update.</p>
          </section>
        </aside>
      </div>
    </PageBody>
  );
}
