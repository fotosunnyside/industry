"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, CheckCircle2, Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfidenceBadge, DemoBadge } from "@/components/app/status-badge";
import { addReviewSuggestionAction, reviewDecisionAction } from "@/lib/actions/estimates";
import type { ReviewSuggestion } from "@/lib/engine";
import type { PriceIntelligence } from "@/lib/data/intelligence";
import { money, unitMoney } from "@/lib/format";

export function ReviewPanel({ estimateId, suggestions, canEdit, entitled }: { estimateId: string; suggestions: ReviewSuggestion[]; canEdit: boolean; entitled: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!entitled)
    return (
      <Upsell title="Review My Estimate" body="Industry checks your scope against related assemblies and templates and lists potential items to review. Included in Pro." />
    );
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(msg);
        router.refresh();
      }
    });
  return (
    <div className="rounded-2xl border bg-white">
      <div className="border-b px-4 py-3">
        <h2 className="font-display text-sm font-extrabold tracking-[0.15em] text-navy uppercase">Potential items to review</h2>
        <p className="text-xs text-muted-foreground">Based on related assemblies and templates. These are suggestions, not mistakes.</p>
      </div>
      {suggestions.length === 0 ? (
        <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
          <CheckCircle2 className="size-4 text-success" /> Nothing else to review for these scopes.
        </div>
      ) : (
        <ul className="divide-y">
          {suggestions.map((s) => (
            <li key={s.key} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="font-medium">{s.label}</div>
                {s.reasons.map((r) => (
                  <div key={r} className="text-xs text-muted-foreground">{r}</div>
                ))}
              </div>
              {canEdit && (
                <div className="flex shrink-0 gap-1.5">
                  <Button size="sm" variant="brand" disabled={pending} onClick={() => act(() => addReviewSuggestionAction(estimateId, s.assemblyCode), `Added ${s.label}`)}>
                    {pending ? <Loader2 className="animate-spin" /> : <Plus />} Add
                  </Button>
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => act(() => reviewDecisionAction(estimateId, s.assemblyCode, "DISMISSED"), "Dismissed")}>
                    <X /> Dismiss
                  </Button>
                  <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => reviewDecisionAction(estimateId, s.assemblyCode, "NOT_APPLICABLE"), "Marked not applicable")}>
                    <Ban /> Not Applicable
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function IntelligencePanel({ data, entitled, estimateId }: { data: PriceIntelligence | null; entitled: boolean; estimateId: string }) {
  if (!entitled || !data)
    return <Upsell title="Is my price right?" body="Compare your price with reference ranges built only from stored price observations, plus your own company history. Included in Pro." />;
  const r = data.range;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border bg-white p-4 sm:p-5">
        <h2 className="font-display text-sm font-extrabold tracking-[0.15em] text-navy uppercase">Is my price right?</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <div className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Your price</div>
            <div className="font-display text-3xl font-extrabold text-navy tabular">{money(data.yourPrice, { cents: false })}</div>
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold tracking-widest text-muted-foreground uppercase">
              Reference range {data.includeDemo && r.status === "OK" && <DemoBadge />}
            </div>
            {r.status === "OK" ? (
              <div className="font-display text-2xl font-extrabold text-navy tabular">
                {money(r.lowSellingPrice, { cents: false })}–{money(r.highSellingPrice, { cents: false })}
              </div>
            ) : (
              <div className="text-sm font-medium text-muted-foreground">{r.message}</div>
            )}
          </div>
          <div>
            <div className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Data confidence</div>
            <div className="mt-1"><ConfidenceBadge level={data.includeDemo ? "INSUFFICIENT_DATA" : data.confidence} /></div>
          </div>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {r.status === "OK" ? r.message : `${r.componentsWithData} of ${r.componentsConsidered} priced components have at least 3 stored observations (${Math.round(r.coverage * 100)}% of cost). A range is shown only when 80% of cost is covered.`}
        </p>
        <div className="mt-2 text-xs">
          {data.includeDemo ? (
            <Link href={`/app/estimates/${estimateId}?tab=intelligence`} className="font-medium text-navy underline">Hide demo observations</Link>
          ) : (
            <Link href={`/app/estimates/${estimateId}?tab=intelligence&demoRange=1`} className="text-muted-foreground underline">Include DEMO observations (for demonstration only — not market data)</Link>
          )}
        </div>
      </div>
      <div tabIndex={0} className="overflow-x-auto rounded-2xl border bg-white">
        <div className="border-b px-4 py-3">
          <h3 className="font-semibold">Company history</h3>
          <p className="text-xs text-muted-foreground">Your own past estimates and recorded actual costs for the same assemblies.</p>
        </div>
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-steel/60 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">Scope</th>
              <th className="px-4 py-2 text-right font-medium">This estimate</th>
              <th className="px-4 py-2 text-right font-medium">Last project</th>
              <th className="px-4 py-2 text-right font-medium">Company average</th>
              <th className="px-4 py-2 text-right font-medium">Actual cost</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data.history.map((h) => (
              <tr key={h.assemblyCode + h.name}>
                <td className="px-4 py-2.5 font-medium">{h.name}<div className="text-xs font-normal text-muted-foreground">per {h.unit}</div></td>
                <td className="px-4 py-2.5 text-right tabular">{unitMoney(h.yourPricePerUnit)}</td>
                <td className="px-4 py-2.5 text-right tabular">{h.lastPricePerUnit === null ? <span className="text-muted-foreground">No history</span> : unitMoney(h.lastPricePerUnit)}</td>
                <td className="px-4 py-2.5 text-right tabular">{h.companyAvgPerUnit === null ? "—" : <>{unitMoney(h.companyAvgPerUnit)} <span className="text-xs text-muted-foreground">({h.companyJobs})</span></>}</td>
                <td className="px-4 py-2.5 text-right tabular">{h.actualCostPerUnit === null ? "—" : <>{unitMoney(h.actualCostPerUnit)} <span className="text-xs text-muted-foreground">cost ({h.actualJobs})</span></>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Upsell({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-dashed bg-white p-6 text-center">
      <h2 className="font-display text-lg font-bold text-navy">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{body}</p>
      <Button asChild variant="brand" className="mt-4">
        <Link href="/app/settings/subscription">See plans</Link>
      </Button>
    </div>
  );
}
