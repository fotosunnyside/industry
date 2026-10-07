"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Calculator, Copy, Loader2, Pencil, Plus, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DemoBadge } from "@/components/app/status-badge";
import { duplicateAssemblyAction, testAssemblyAction, toggleFavoriteAssemblyAction } from "@/lib/actions/assemblies";
import type { AssemblyDraft } from "@/lib/assembly-draft";
import type { AssemblyResult } from "@/lib/engine";
import { money, num, unitMoney } from "@/lib/format";

export function AssemblyDetailActions({ id, code, lineageId, isCompany, favorite, canDuplicate }: { id: string; code: string; lineageId: string; isCompany: boolean; favorite: boolean; canDuplicate: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="outline" size="icon" aria-label={favorite ? "Remove from quick assemblies" : "Add to quick assemblies"} onClick={() => start(async () => { await toggleFavoriteAssemblyAction(lineageId, !favorite); router.refresh(); })}>
        <Star className={favorite ? "fill-brand text-brand" : ""} />
      </Button>
      {isCompany ? (
        <Button asChild variant="outline"><Link href={`/app/assemblies/${id}/edit`}><Pencil /> Edit</Link></Button>
      ) : (
        canDuplicate && (
          <Button variant="outline" disabled={pending} onClick={() => start(async () => { const r = await duplicateAssemblyAction(id); if (!r.ok) toast.error(r.error); else { toast.success("Duplicated to your company assemblies"); router.push(`/app/assemblies/${r.data!.id}/edit`); } })}>
            {pending ? <Loader2 className="animate-spin" /> : <Copy />} Duplicate & modify
          </Button>
        )
      )}
      <Button asChild variant="brand"><Link href={`/app/new?assembly=${encodeURIComponent(code)}`}><Plus /> Estimate with this</Link></Button>
    </>
  );
}

export function AssemblyTester({ draft }: { draft: AssemblyDraft }) {
  const [inputs, setInputs] = useState<Record<string, number | null>>(() => Object.fromEntries(draft.inputs.map((i) => [i.key, i.defaultValue ?? null])));
  const [result, setResult] = useState<AssemblyResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <section className="rounded-2xl border bg-white p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Test calculation</h2>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => { const r = await testAssemblyAction(draft, inputs, {}); if (!r.ok) toast.error(r.error); else setResult(r.data!); })}>
          {pending ? <Loader2 className="animate-spin" /> : <Calculator />} Calculate
        </Button>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {draft.inputs.map((i) => (
          <label key={i.key} className="space-y-1 text-xs">
            <span className="text-muted-foreground">{i.label} ({i.unit})</span>
            <Input type="number" step="any" value={inputs[i.key] ?? ""} onChange={(e) => setInputs({ ...inputs, [i.key]: e.target.value === "" ? null : Number(e.target.value) })} />
          </label>
        ))}
      </div>
      {result && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-[11px] text-muted-foreground"><tr><th className="py-1">Component</th><th className="text-right">Theoretical qty</th><th className="text-right">With waste</th><th className="text-right">Unit cost</th><th className="text-right">Cost</th></tr></thead>
            <tbody className="divide-y">
              {result.components.map((c) => (
                <tr key={c.key}>
                  <td className="py-1.5">{c.name} {c.usesDemoData && <DemoBadge />}{c.issues[0] && <div className="text-xs font-semibold text-amber-700">{c.issues[0].message}</div>}</td>
                  <td className="text-right tabular">{c.baseQuantity !== null ? `${num(c.baseQuantity, 4)} ${c.unit}` : "—"}</td>
                  <td className="text-right tabular">{c.quantity !== null ? num(c.quantity, 4) : "—"}</td>
                  <td className="text-right tabular">{c.unitCost !== null ? unitMoney(c.unitCost) : c.laborRate !== null ? `${unitMoney(c.laborRate)}/hr` : "—"}</td>
                  <td className="text-right font-semibold tabular">{c.status === "COMPLETE" ? money(c.cost.direct) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2 text-right text-sm">Direct cost <strong className="tabular">{money(result.totals.direct)}</strong> · {num(result.totals.laborHours, 2)} labor hr</div>
        </div>
      )}
    </section>
  );
}
