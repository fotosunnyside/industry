"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, CircleHelp, History, Loader2, MoreVertical, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { NumberCell } from "@/components/app/number-cell";
import { CostDetailsDialog } from "@/components/app/cost-details-dialog";
import { DemoBadge } from "@/components/app/status-badge";
import {
  applyLatestCatalogAction,
  previewLatestCatalogAction,
  refreshPricesAction,
  removeEstimateAssemblyAction,
  renameEstimateAssemblyAction,
  updateAssemblyInputsAction,
  updateComponentOverrideAction,
} from "@/lib/actions/estimates";
import type { EstimateAssemblyView } from "@/lib/data/estimates";
import type { ComponentOverrides, ComponentResult, SnapshotChange } from "@/lib/engine";
import { date, money, num, unitMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

const ISSUE_LABEL: Record<string, string> = {
  PRICE_REQUIRED: "PRICE REQUIRED",
  PRODUCTIVITY_REQUIRED: "PRODUCTIVITY REQUIRED",
  MEASUREMENT_REQUIRED: "MEASUREMENT REQUIRED",
  LABOR_RATE_REQUIRED: "LABOR RATE REQUIRED",
  FORMULA_ERROR: "FORMULA ERROR",
  UNIT_MISMATCH: "UNIT MISMATCH",
  NESTING_LIMIT: "NESTING ERROR",
};

export function issueLabel(c: ComponentResult): string | null {
  const i = c.issues[0];
  return i ? (ISSUE_LABEL[i.code] ?? i.code) : null;
}

export function AssemblyLine({ line, projectId, canEdit, canSaveToCatalog }: { line: EstimateAssemblyView; projectId: string; canEdit: boolean; canSaveToCatalog: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(line.result.status === "INCOMPLETE");
  const [pending, start] = useTransition();
  const [details, setDetails] = useState<ComponentResult | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const [diff, setDiff] = useState<{ changes: SnapshotChange[]; fromVersion: number; toVersion: number } | null>(null);
  const r = line.result;
  const primary = line.snapshot.inputs.find((i) => i.key === line.snapshot.primaryInput);
  const primaryValue = primary ? line.inputs[primary.key] : null;
  const incomplete = r.components.filter((c) => c.status === "INCOMPLETE").length + (r.issues.some((i) => !i.componentKey) ? 1 : 0);
  const updateAvailable = line.latestVersion !== null && line.latestVersion > line.assemblyVersion;

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, success?: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? "Failed");
      else {
        if (success) toast.success(success);
        router.refresh();
      }
    });

  const setOverride = (key: string, ov: ComponentOverrides) => act(() => updateComponentOverrideAction(line.id, key, ov));
  const setInput = (key: string, v: number | null) => act(() => updateAssemblyInputsAction(line.id, { [key]: v }));

  const header = (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-muted" aria-expanded={open} aria-label={open ? "Collapse" : "Expand"}>
        {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
      </button>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => setOpen((o) => !o)} className="block truncate text-left font-semibold text-navy">
          {line.name}
        </button>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>{line.assemblyCode} · v{line.assemblyVersion}</span>
          {incomplete > 0 && <span className="rounded bg-amber-100 px-1.5 font-semibold text-amber-800">{incomplete} need{incomplete === 1 ? "s" : ""} info</span>}
          {r.usesDemoData && <DemoBadge />}
          {updateAvailable && <span className="rounded bg-sky-100 px-1.5 font-semibold text-sky-800">v{line.latestVersion} available</span>}
          {pending && <Loader2 className="size-3 animate-spin" />}
        </div>
      </div>
      {canEdit && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Line actions">
              <MoreVertical className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setRenameOpen(true)}><Pencil /> Rename / customer description</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => act(() => refreshPricesAction(line.id), "Prices refreshed from your current cost data")}><RefreshCw /> Refresh prices</DropdownMenuItem>
            {updateAvailable && (
              <DropdownMenuItem
                onSelect={() =>
                  start(async () => {
                    const res = await previewLatestCatalogAction(line.id);
                    if (!res.ok) toast.error(res.error);
                    else setDiff(res.data!);
                  })
                }
              >
                <History /> Update to latest catalog…
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => act(() => removeEstimateAssemblyAction(line.id), "Removed")}>
              <Trash2 /> Remove
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );

  return (
    <div className="border-b last:border-b-0">
      {/* Desktop row */}
      <div className="hidden grid-cols-[minmax(0,2.4fr)_90px_repeat(4,minmax(0,1fr))_minmax(0,1.1fr)_minmax(0,1.1fr)] items-center gap-2 px-3 py-2.5 lg:grid">
        {header}
        <div className="text-right text-sm tabular">{primaryValue !== null && primaryValue !== undefined ? `${num(primaryValue)} ${primary?.unit}` : <span className="text-amber-700">—</span>}</div>
        <Money v={r.totals.material} />
        <Money v={r.totals.labor} />
        <Money v={r.totals.equipment} />
        <Money v={r.totals.subcontractor + r.totals.allowance + r.totals.other} />
        <div className="text-right text-sm font-semibold tabular">{money(r.totals.direct)}</div>
        <div className="text-right text-sm font-bold text-navy tabular">{money(line.sellingPrice)}</div>
      </div>
      {/* Mobile card header */}
      <div className="px-3 py-3 lg:hidden">
        {header}
        <div className="mt-2 grid grid-cols-3 gap-2 pl-9 text-xs">
          <div>
            <div className="text-muted-foreground">Quantity</div>
            <div className="font-medium tabular">{primaryValue !== null && primaryValue !== undefined ? `${num(primaryValue)} ${primary?.unit}` : "—"}</div>
          </div>
          <div>
            <div className="text-muted-foreground">Direct cost</div>
            <div className="font-semibold tabular">{money(r.totals.direct)}</div>
          </div>
          <div className="text-right">
            <div className="text-muted-foreground">Selling price</div>
            <div className="font-bold text-navy tabular">{money(line.sellingPrice)}</div>
          </div>
        </div>
      </div>

      {open && (
        <div className="space-y-4 border-t bg-steel/30 px-3 py-4 sm:px-4">
          {/* Measurements & modifiers */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {line.snapshot.inputs.map((inp) => {
              const v = line.inputs[inp.key];
              const effective = v ?? inp.defaultValue ?? null;
              const missing = inp.required && (effective === null || effective === undefined);
              return (
                <div key={inp.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs font-medium">
                    <span>{inp.label}</span>
                    {missing && <span className="rounded bg-amber-100 px-1 text-[10px] font-bold text-amber-800">MEASUREMENT REQUIRED</span>}
                  </div>
                  <div className="rounded-md border bg-white">
                    <NumberCell
                      ariaLabel={inp.label}
                      value={v ?? null}
                      placeholder={inp.defaultValue !== undefined && inp.defaultValue !== null ? `${inp.defaultValue} (default)` : "Enter"}
                      suffix={inp.unit}
                      disabled={!canEdit}
                      highlight={missing ? "required" : null}
                      onCommit={(nv) => setInput(inp.key, nv)}
                    />
                  </div>
                </div>
              );
            })}
            {line.snapshot.modifiers.map((m) => {
              const selected = line.modifierSelections[m.key] ?? m.options.find((o) => o.isDefault)?.key ?? m.options[0]?.key;
              return (
                <div key={m.key} className="space-y-1">
                  <div className="text-xs font-medium">{m.label}</div>
                  <Select value={selected} disabled={!canEdit} onValueChange={(v) => act(() => updateAssemblyInputsAction(line.id, {}, { ...line.modifierSelections, [m.key]: v }))}>
                    <SelectTrigger aria-label={m.label} className="h-9 w-full bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {m.options.map((o) => (
                        <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              );
            })}
          </div>

          {Object.keys(r.variables).length > line.snapshot.inputs.length && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {line.snapshot.derived.map((d) => (
                <span key={d.key}>{d.label}: <strong className="text-foreground tabular">{r.variables[d.key] !== undefined ? num(r.variables[d.key], 3) : "—"}</strong>{d.unit ? ` ${d.unit}` : ""}</span>
              ))}
            </div>
          )}

          {/* Components — desktop table */}
          <div className="hidden overflow-x-auto rounded-xl border bg-white lg:block">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-steel/60 text-[11px] text-muted-foreground">
                <tr>
                  <th className="w-8 px-2 py-2" />
                  <th className="px-2 py-2 text-left font-medium">Component</th>
                  <th className="px-2 py-2 text-right font-medium">Qty</th>
                  <th className="px-2 py-2 text-left font-medium">Unit</th>
                  <th className="px-2 py-2 text-right font-medium">Waste %</th>
                  <th className="px-2 py-2 text-right font-medium">Unit cost / Rate</th>
                  <th className="px-2 py-2 text-right font-medium">Hr / unit</th>
                  <th className="px-2 py-2 text-right font-medium">Hours</th>
                  <th className="px-2 py-2 text-right font-medium">Direct cost</th>
                  <th className="w-8 px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {r.components.map((c) => {
                  const ov = line.overrides[c.key] ?? {};
                  const isLabor = c.costType === "LABOR";
                  const label = issueLabel(c);
                  return (
                    <tr key={c.key} className={cn(c.status === "DISABLED" && "opacity-55")}>
                      <td className="px-2 py-1.5 text-center">
                        <Checkbox
                          checked={c.enabled}
                          disabled={!canEdit}
                          aria-label={`Include ${c.name}`}
                          onCheckedChange={(v) => setOverride(c.key, { enabled: v === true ? (c.isOptional ? true : null) : false })}
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <div className="font-medium">{c.name}</div>
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          {c.costType.toLowerCase()}
                          {c.isOptional && " · optional"}
                          {c.usesDemoData && <DemoBadge />}
                          {label && <span className="rounded bg-amber-100 px-1 font-bold text-amber-800">{label}</span>}
                        </div>
                      </td>
                      <td className="w-28 px-1 py-1">
                        <NumberCell ariaLabel={`${c.name} quantity`} value={ov.quantity ?? c.quantity} disabled={!canEdit || c.status === "DISABLED"} highlight={ov.quantity !== undefined && ov.quantity !== null ? "override" : null} onCommit={(v) => setOverride(c.key, { quantity: v })} />
                      </td>
                      <td className="px-2 py-1.5 text-xs text-muted-foreground">{c.unit}</td>
                      <td className="w-20 px-1 py-1">
                        {c.costType === "MATERIAL" ? (
                          <NumberCell ariaLabel={`${c.name} waste`} value={c.wastePercent} disabled={!canEdit} highlight={ov.wastePercent !== undefined && ov.wastePercent !== null ? "override" : null} onCommit={(v) => setOverride(c.key, { wastePercent: v })} />
                        ) : (
                          <span className="block text-right text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="w-32 px-1 py-1">
                        {isLabor ? (
                          <NumberCell ariaLabel={`${c.name} labor rate`} value={c.laborRate} suffix="/hr" disabled={!canEdit} placeholder="Rate" highlight={ov.laborRate !== undefined && ov.laborRate !== null ? "override" : c.laborRate === null ? "required" : null} onCommit={(v) => setOverride(c.key, { laborRate: v })} />
                        ) : (
                          <button type="button" onClick={() => setDetails(c)} className={cn("w-full rounded-md px-2 py-1 text-right text-sm tabular hover:bg-steel", c.unitCost === null && "font-bold text-amber-700", ov.unitCost !== undefined && ov.unitCost !== null && "bg-brand/15 font-semibold")}>
                            {c.unitCost === null ? "PRICE REQUIRED" : unitMoney(c.unitCost)}
                          </button>
                        )}
                      </td>
                      <td className="w-24 px-1 py-1">
                        {isLabor && c.unit !== "HR" ? (
                          <NumberCell ariaLabel={`${c.name} hours per unit`} value={c.hoursPerUnit} disabled={!canEdit} placeholder="hr" highlight={ov.hoursPerUnit !== undefined && ov.hoursPerUnit !== null ? "override" : c.hoursPerUnit === null ? "required" : null} onCommit={(v) => setOverride(c.key, { hoursPerUnit: v })} />
                        ) : (
                          <span className="block text-right text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular">{c.laborHours !== null ? num(c.laborHours, 1) : ""}</td>
                      <td className="px-2 py-1.5 text-right font-semibold tabular">{c.status === "COMPLETE" ? money(c.cost.direct) : c.status === "DISABLED" ? "—" : <span className="text-amber-700">—</span>}</td>
                      <td className="px-2 py-1.5"><Explain c={c} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Components — mobile cards */}
          <ul className="space-y-2 lg:hidden">
            {r.components.map((c) => {
              const ov = line.overrides[c.key] ?? {};
              const isLabor = c.costType === "LABOR";
              const label = issueLabel(c);
              return (
                <li key={c.key} className={cn("rounded-xl border bg-white p-3", c.status === "DISABLED" && "opacity-60")}>
                  <div className="flex items-start gap-2">
                    <Checkbox className="mt-0.5" checked={c.enabled} disabled={!canEdit} aria-label={`Include ${c.name}`} onCheckedChange={(v) => setOverride(c.key, { enabled: v === true ? (c.isOptional ? true : null) : false })} />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{c.name}</div>
                      <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                        {c.costType.toLowerCase()} {c.usesDemoData && <DemoBadge />} {label && <span className="rounded bg-amber-100 px-1 font-bold text-amber-800">{label}</span>}
                      </div>
                    </div>
                    <div className="text-right font-semibold tabular">{c.status === "COMPLETE" ? money(c.cost.direct) : "—"}</div>
                    <Explain c={c} />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    <label className="space-y-0.5">
                      <span className="text-muted-foreground">Qty ({c.unit})</span>
                      <div className="rounded-md border"><NumberCell ariaLabel={`${c.name} quantity`} value={ov.quantity ?? c.quantity} disabled={!canEdit} highlight={ov.quantity != null ? "override" : null} onCommit={(v) => setOverride(c.key, { quantity: v })} /></div>
                    </label>
                    {isLabor ? (
                      <>
                        <label className="space-y-0.5">
                          <span className="text-muted-foreground">Rate ($/hr)</span>
                          <div className="rounded-md border"><NumberCell ariaLabel={`${c.name} rate`} value={c.laborRate} disabled={!canEdit} highlight={c.laborRate === null ? "required" : ov.laborRate != null ? "override" : null} onCommit={(v) => setOverride(c.key, { laborRate: v })} /></div>
                        </label>
                        {c.unit !== "HR" && (
                          <label className="space-y-0.5">
                            <span className="text-muted-foreground">Hours per {c.unit}</span>
                            <div className="rounded-md border"><NumberCell ariaLabel={`${c.name} hours per unit`} value={c.hoursPerUnit} disabled={!canEdit} highlight={c.hoursPerUnit === null ? "required" : ov.hoursPerUnit != null ? "override" : null} onCommit={(v) => setOverride(c.key, { hoursPerUnit: v })} /></div>
                          </label>
                        )}
                        <div className="space-y-0.5">
                          <span className="text-muted-foreground">Labor hours</span>
                          <div className="py-1.5 font-medium tabular">{c.laborHours !== null ? num(c.laborHours, 1) : "—"}</div>
                        </div>
                      </>
                    ) : (
                      <div className="space-y-0.5">
                        <span className="text-muted-foreground">Unit cost</span>
                        <button type="button" onClick={() => setDetails(c)} className={cn("block w-full rounded-md border px-2 py-1.5 text-right tabular", c.unitCost === null && "font-bold text-amber-700")}>
                          {c.unitCost === null ? "PRICE REQUIRED" : `${unitMoney(c.unitCost)}/${c.unit}`}
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
            <p><strong className="text-foreground">Why is this scope included?</strong> {line.inclusionReason}</p>
            <p>
              <strong className="text-foreground">Catalog version:</strong> {line.assemblyCode} v{line.assemblyVersion}, snapshot {date(line.snapshot.capturedAt)}. Catalog changes never alter this estimate unless you update it.
            </p>
          </div>
        </div>
      )}

      {details && (
        <CostDetailsDialog
          open={!!details}
          onOpenChange={(o) => !o && setDetails(null)}
          title={`${details.name} — ${line.name}`}
          costItemId={line.snapshot.components.find((x) => x.key === details.key)?.costItemId}
          unit={details.unit}
          projectId={projectId}
          frozen={line.snapshot.components.find((x) => x.key === details.key)?.price}
          override={line.overrides[details.key]?.unitCost}
          canEdit={canEdit}
          canSaveToCatalog={canSaveToCatalog}
          onSave={async (unitCost, opts) => {
            const res = await updateComponentOverrideAction(line.id, details.key, { unitCost }, opts);
            if (!res.ok) toast.error(res.error);
            else {
              toast.success(unitCost === null ? "Using catalog price" : "Price updated");
              router.refresh();
            }
          }}
        />
      )}

      <RenameDialog open={renameOpen} onOpenChange={setRenameOpen} line={line} onSaved={() => router.refresh()} />

      <Dialog open={!!diff} onOpenChange={(o) => !o && setDiff(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update to latest catalog</DialogTitle>
            <DialogDescription>
              {line.name}: v{diff?.fromVersion} → v{diff?.toVersion}. Review the differences before applying. Your measurements and overrides are kept.
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-72 space-y-1.5 overflow-y-auto text-sm">
            {diff?.changes.length === 0 && <li className="text-muted-foreground">No differences.</li>}
            {diff?.changes.map((c, i) => (
              <li key={i} className="rounded-lg border px-3 py-2">
                <div className="font-medium">{c.label}</div>
                {(c.before !== undefined || c.after !== undefined) && (
                  <div className="text-xs text-muted-foreground tabular">
                    {String(c.before ?? "—")} → <strong className="text-foreground">{String(c.after ?? "—")}</strong>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setDiff(null)}>Keep current snapshot</Button>
            <Button
              variant="brand"
              className="flex-1"
              disabled={pending}
              onClick={() =>
                act(async () => {
                  const res = await applyLatestCatalogAction(line.id);
                  setDiff(null);
                  return res;
                }, "Updated to the latest catalog version")
              }
            >
              Apply update
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Money({ v }: { v: number }) {
  return <div className={cn("text-right text-sm tabular", v === 0 && "text-muted-foreground/60")}>{v === 0 ? "—" : money(v)}</div>;
}

function Explain({ c }: { c: ComponentResult }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`How ${c.name} was calculated`}>
          <CircleHelp className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 text-xs">
        <div className="mb-1.5 font-semibold">How this was calculated</div>
        <ol className="space-y-1">
          {c.explanation.map((e, i) => (
            <li key={i} className="tabular">{e}</li>
          ))}
          {c.issues.map((i, k) => (
            <li key={`i${k}`} className="font-medium text-amber-700">{i.message}</li>
          ))}
        </ol>
        {c.appliedModifiers.length > 0 && (
          <div className="mt-2 border-t pt-2">
            <div className="font-semibold">Modifiers applied</div>
            {c.appliedModifiers.map((m, i) => (
              <div key={i}>{m.modifierLabel}: {m.optionLabel} ({m.operation === "MULTIPLY" ? `×${m.value}` : `+${m.value}`} {m.target.toLowerCase().replace(/_/g, " ")})</div>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function RenameDialog({ open, onOpenChange, line, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; line: EstimateAssemblyView; onSaved: () => void }) {
  const [name, setName] = useState(line.name);
  const [desc, setDesc] = useState(line.customerDescription ?? "");
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Line name & customer description</DialogTitle>
          <DialogDescription>Shown on the proposal. Internal costs are never shown to the customer.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Customer description</Label><Textarea rows={4} value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
          <Button
            variant="brand"
            className="w-full"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await renameEstimateAssemblyAction(line.id, name, desc);
                if (!res.ok) toast.error(res.error);
                else {
                  onOpenChange(false);
                  onSaved();
                }
              })
            }
          >
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
