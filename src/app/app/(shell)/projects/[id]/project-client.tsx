"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText, Loader2, Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NumberCell } from "@/components/app/number-cell";
import { StatusBadge } from "@/components/app/status-badge";
import { saveActualAction, startActualsAction, updateProjectStatusAction, uploadCostDocumentAction } from "@/lib/actions/projects";
import { PROJECT_STATUSES } from "@/lib/statuses";
import { date, money, num } from "@/lib/format";
import { cn } from "@/lib/utils";

export function ProjectStatusSelect({ projectId, status, disabled }: { projectId: string; status: string; disabled: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Select
      value={status}
      disabled={disabled || pending}
      onValueChange={(v) =>
        start(async () => {
          const r = await updateProjectStatusAction(projectId, v);
          if (!r.ok) toast.error(r.error);
          else router.refresh();
        })
      }
    >
      <SelectTrigger aria-label="Project status" className="w-44"><SelectValue>{<StatusBadge status={status} />}</SelectValue></SelectTrigger>
      <SelectContent>
        {PROJECT_STATUSES.map((s) => (
          <SelectItem key={s} value={s}><StatusBadge status={s} /></SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

type Actual = {
  id: string;
  description: string;
  unit: string | null;
  assemblyCode: string | null;
  estimatedQuantity: number | null;
  actualQuantity: number | null;
  estimatedMaterial: number | null;
  actualMaterial: number | null;
  estimatedLaborHours: number | null;
  actualLaborHours: number | null;
  estimatedLaborCost: number | null;
  actualLaborCost: number | null;
  estimatedEquipment: number | null;
  actualEquipment: number | null;
  estimatedSubcontractor: number | null;
  actualSubcontractor: number | null;
  estimatedTotal: number | null;
  actualTotal: number | null;
  notes: string | null;
};

function variance(est: number | null, act: number | null) {
  if (est === null || act === null) return null;
  return act - est;
}

export function ActualsEditor({ projectId, rows, canEdit, hasEstimate, status }: { projectId: string; rows: Actual[]; canEdit: boolean; hasEstimate: boolean; status: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const save = (r: Actual, patch: Partial<Actual>) =>
    start(async () => {
      const n = { ...r, ...patch };
      const res = await saveActualAction(projectId, r.id, {
        description: n.description,
        unit: n.unit,
        actualQuantity: n.actualQuantity,
        actualMaterial: n.actualMaterial,
        actualLaborHours: n.actualLaborHours,
        actualLaborCost: n.actualLaborCost,
        actualEquipment: n.actualEquipment,
        actualSubcontractor: n.actualSubcontractor,
        notes: n.notes,
      });
      if (!res.ok) toast.error(res.error);
      else router.refresh();
    });
  const totEst = rows.reduce((a, r) => a + (r.estimatedTotal ?? 0), 0);
  const totAct = rows.reduce((a, r) => a + (r.actualTotal ?? 0), 0);
  const recorded = rows.filter((r) => r.actualTotal !== null).length;

  return (
    <section className="rounded-2xl border bg-white">
      <div className="flex flex-col gap-2 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-semibold">Actual vs. estimated</h2>
          <p className="text-xs text-muted-foreground">Record what the job really cost. Your company intelligence learns from completed work — it stays private to your company.</p>
        </div>
        <div className="flex gap-2">
          {pending && <Loader2 className="size-4 animate-spin" />}
          {canEdit && hasEstimate && (
            <Button size="sm" variant="outline" onClick={() => start(async () => { const r = await startActualsAction(projectId); if (!r.ok) toast.error(r.error); else router.refresh(); })}>
              <Plus /> Load lines from estimate
            </Button>
          )}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">{status === "COMPLETED" || status === "IN_PROGRESS" ? "Load the estimate's lines to start recording actual costs." : "Track actuals once work begins."}</p>
      ) : (
        <>
          <div tabIndex={0} className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-steel/60 text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Scope</th>
                  <th className="px-2 py-2 text-right font-medium">Qty est. / actual</th>
                  <th className="px-2 py-2 text-right font-medium">Material est. / actual</th>
                  <th className="px-2 py-2 text-right font-medium">Labor hr est. / actual</th>
                  <th className="px-2 py-2 text-right font-medium">Labor $ est. / actual</th>
                  <th className="px-2 py-2 text-right font-medium">Equip est. / actual</th>
                  <th className="px-2 py-2 text-right font-medium">Sub est. / actual</th>
                  <th className="px-2 py-2 text-right font-medium">Total est. / actual</th>
                  <th className="px-3 py-2 text-right font-medium">Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => {
                  const v = variance(r.estimatedTotal, r.actualTotal);
                  const pair = (est: number | null, act: number | null, key: keyof Actual, isMoney = true) => (
                    <td className="px-1 py-1.5 align-top">
                      <div className="text-right text-xs text-muted-foreground tabular">{isMoney ? money(est) : num(est)}</div>
                      <NumberCell ariaLabel={`${r.description} actual ${String(key)}`} value={act} disabled={!canEdit} placeholder="actual" onCommit={(nv) => save(r, { [key]: nv } as Partial<Actual>)} />
                    </td>
                  );
                  return (
                    <tr key={r.id}>
                      <td className="px-3 py-2 align-top">
                        <div className="font-medium">{r.description}</div>
                        <div className="text-xs text-muted-foreground">{r.assemblyCode ?? "Custom"}{r.unit ? ` · ${r.unit}` : ""}</div>
                      </td>
                      {pair(r.estimatedQuantity, r.actualQuantity, "actualQuantity", false)}
                      {pair(r.estimatedMaterial, r.actualMaterial, "actualMaterial")}
                      {pair(r.estimatedLaborHours, r.actualLaborHours, "actualLaborHours", false)}
                      {pair(r.estimatedLaborCost, r.actualLaborCost, "actualLaborCost")}
                      {pair(r.estimatedEquipment, r.actualEquipment, "actualEquipment")}
                      {pair(r.estimatedSubcontractor, r.actualSubcontractor, "actualSubcontractor")}
                      <td className="px-2 py-2 text-right align-top tabular">
                        <div className="text-xs text-muted-foreground">{money(r.estimatedTotal)}</div>
                        <div className="font-semibold">{money(r.actualTotal)}</div>
                      </td>
                      <td className={cn("px-3 py-2 text-right align-top font-semibold tabular", v === null ? "text-muted-foreground" : v > 0 ? "text-rose-700" : "text-emerald-700")}>
                        {v === null ? "—" : `${v > 0 ? "+" : ""}${money(v)}`}
                        {v !== null && r.estimatedTotal ? <div className="text-[11px] font-normal">{((v / r.estimatedTotal) * 100).toFixed(1)}%</div> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap justify-end gap-6 border-t px-4 py-3 text-sm">
            <span>Estimated <strong className="tabular">{money(totEst)}</strong></span>
            <span>Actual ({recorded}/{rows.length} recorded) <strong className="tabular">{money(totAct)}</strong></span>
            {recorded === rows.length && totEst > 0 && (
              <span className={totAct > totEst ? "text-rose-700" : "text-emerald-700"}>Variance <strong className="tabular">{money(totAct - totEst)}</strong> ({(((totAct - totEst) / totEst) * 100).toFixed(1)}%)</span>
            )}
          </div>
        </>
      )}
    </section>
  );
}

export function CostDocuments({ projectId, docs, actuals, canEdit }: { projectId: string; docs: { id: string; fileId: string; documentType: string; vendor: string | null; amount: number | null; documentDate: string | null; fileName: string }[]; actuals: { id: string; description: string }[]; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [type, setType] = useState("INVOICE");
  const [actualId, setActualId] = useState("");
  return (
    <section className="rounded-2xl border bg-white p-4">
      <h2 className="font-semibold">Cost documents</h2>
      <p className="text-xs text-muted-foreground">Invoices, receipts, purchase orders and subcontractor invoices backing your actual costs.</p>
      {canEdit && (
        <form
          className="mt-3 grid gap-2 sm:grid-cols-[150px_1fr_120px_140px_1fr_auto]"
          action={(fd) => {
            fd.set("documentType", type);
            fd.set("actualCostId", actualId);
            start(async () => {
              const r = await uploadCostDocumentAction(projectId, fd);
              if (!r.ok) toast.error(r.error);
              else {
                toast.success("Document attached");
                router.refresh();
              }
            });
          }}
        >
          <Select value={type} onValueChange={setType}>
            <SelectTrigger aria-label="Document type" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {["INVOICE", "RECEIPT", "PURCHASE_ORDER", "SUBCONTRACTOR_INVOICE", "QUOTE"].map((t) => (
                <SelectItem key={t} value={t}>{t.replace(/_/g, " ").toLowerCase()}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input name="vendor" placeholder="Vendor" />
          <Input name="amount" type="number" step="0.01" min={0} placeholder="Amount" />
          <Input name="documentDate" type="date" />
          <Select value={actualId} onValueChange={setActualId}>
            <SelectTrigger aria-label="Link to scope" className="w-full"><SelectValue placeholder="Link to scope (optional)" /></SelectTrigger>
            <SelectContent>{actuals.map((a) => <SelectItem key={a.id} value={a.id}>{a.description}</SelectItem>)}</SelectContent>
          </Select>
          <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-navy px-3 text-sm font-medium text-white">
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Upload
            <input type="file" name="file" accept="application/pdf,image/*" className="sr-only" onChange={(e) => e.currentTarget.form?.requestSubmit()} />
          </label>
        </form>
      )}
      <ul className="mt-3 divide-y">
        {docs.length === 0 && <li className="py-2 text-sm text-muted-foreground">No documents attached.</li>}
        {docs.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-2 py-2 text-sm">
            <a href={`/api/files/${d.fileId}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2 hover:underline">
              <FileText className="size-4 shrink-0" /> <span className="truncate">{d.fileName}</span>
            </a>
            <span className="shrink-0 text-xs text-muted-foreground">{d.documentType.replace(/_/g, " ").toLowerCase()}{d.vendor ? ` · ${d.vendor}` : ""}{d.documentDate ? ` · ${date(d.documentDate)}` : ""}{d.amount !== null ? ` · ${money(d.amount)}` : ""}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
