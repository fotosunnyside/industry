"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Calculator, Layers, Loader2, Plus, Save, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AssemblyPickerDialog } from "@/components/app/assembly-picker";
import { DemoBadge } from "@/components/app/status-badge";
import type { AssemblyDraft, DraftComponent, DraftModifier } from "@/lib/assembly-draft";
import { COST_TYPES, STANDARD_UNITS, validateFormula, type AssemblyResult } from "@/lib/engine";
import { TRADES } from "@/lib/trades";
import { money, num, unitMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface BuilderProps {
  initial: AssemblyDraft;
  existingId: string | null;
  laborRoles: { id: string; name: string; isCompany: boolean }[];
  mode: "company" | "industry";
  onSave: (draft: AssemblyDraft, status: string) => Promise<{ ok: true; data?: { id: string; version: number } } | { ok: false; error: string }>;
  onTest: (draft: AssemblyDraft, inputs: Record<string, number | null>, modifiers: Record<string, string>) => Promise<{ ok: true; data?: AssemblyResult } | { ok: false; error: string }>;
  afterSaveHref: (id: string) => string;
  statuses: string[];
  defaultStatus?: string;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "item";

export function AssemblyBuilder({ initial, existingId, laborRoles, mode, onSave, onTest, afterSaveHref, statuses, defaultStatus }: BuilderProps) {
  const router = useRouter();
  const [d, setD] = useState<AssemblyDraft>(initial);
  const [status, setStatus] = useState(defaultStatus ?? statuses[statuses.length - 1]);
  const [saving, startSave] = useTransition();
  const [testing, startTest] = useTransition();
  const [testInputs, setTestInputs] = useState<Record<string, number | null>>(() => Object.fromEntries(initial.inputs.map((i) => [i.key, i.defaultValue ?? null])));
  const [testMods, setTestMods] = useState<Record<string, string>>({});
  const [result, setResult] = useState<AssemblyResult | null>(null);
  const [itemPickerFor, setItemPickerFor] = useState<number | null>(null);
  const [subPickerFor, setSubPickerFor] = useState<number | null>(null);

  const vars = useMemo(() => [...d.inputs.map((i) => i.key), ...d.derived.map((x) => x.key)], [d.inputs, d.derived]);
  const setComp = (i: number, patch: Partial<DraftComponent>) => setD((cur) => ({ ...cur, components: cur.components.map((c, k) => (k === i ? { ...c, ...patch } : c)) }));
  const formulaError = (f: string, allowed: string[]) => {
    if (!f.trim()) return "Required";
    const r = validateFormula(f, allowed);
    return r.ok ? null : r.error;
  };

  const addComponent = (costType: DraftComponent["costType"]) =>
    setD((cur) => {
      const base = costType.toLowerCase();
      let key = base;
      let n = 1;
      while (cur.components.some((c) => c.key === key)) key = `${base}_${++n}`;
      return {
        ...cur,
        components: [
          ...cur.components,
          { key, name: costType === "LABOR" ? "Installation labor" : `New ${base}`, costType, quantityFormula: cur.primaryInput, unit: costType === "LABOR" ? cur.estimateUnit : cur.estimateUnit, wastePercent: costType === "MATERIAL" ? 5 : 0, isOptional: false, defaultEnabled: true, hoursPerUnit: null },
        ],
      };
    });

  const runTest = () =>
    startTest(async () => {
      const r = await onTest(d, testInputs, testMods);
      if (!r.ok) toast.error(r.error);
      else setResult(r.data!);
    });

  const save = () =>
    startSave(async () => {
      const r = await onSave(d, status);
      if (!r.ok) toast.error(r.error);
      else {
        toast.success(`Saved v${r.data!.version}`);
        router.push(afterSaveHref(r.data!.id));
        router.refresh();
      }
    });

  return (
    <div className="space-y-6">
      {/* Basics */}
      <section className="grid gap-4 rounded-2xl border bg-white p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
        <div className="space-y-1.5 sm:col-span-2"><Label>Assembly name</Label><Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="e.g. Paver walkway on 4&quot; base" /></div>
        <div className="space-y-1.5"><Label>Code</Label><Input value={d.code} onChange={(e) => setD({ ...d, code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "") })} /></div>
        <div className="space-y-1.5">
          <Label>Trade</Label>
          <Select value={d.tradeKey} onValueChange={(v) => setD({ ...d, tradeKey: v })}>
            <SelectTrigger aria-label="Trade" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{TRADES.map((t) => <SelectItem key={t.key} value={t.key}>{t.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5"><Label>Category</Label><Input value={d.category ?? ""} onChange={(e) => setD({ ...d, category: e.target.value })} placeholder="e.g. Hardscape" /></div>
        <div className="space-y-1.5"><Label>Estimate unit</Label><UnitSelect value={d.estimateUnit} onChange={(v) => setD({ ...d, estimateUnit: v })} /></div>
        <div className="space-y-1.5 sm:col-span-2"><Label>Description (shown to customers by default)</Label><Textarea rows={2} value={d.description ?? ""} onChange={(e) => setD({ ...d, description: e.target.value })} /></div>
      </section>

      {/* Inputs & derived */}
      <section className="rounded-2xl border bg-white p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold">Measurements</h2>
            <p className="text-xs text-muted-foreground">Inputs the estimator enters. Required inputs show MEASUREMENT REQUIRED until entered — never zero.</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setD({ ...d, inputs: [...d.inputs, { key: `input_${d.inputs.length + 1}`, label: "New input", unit: "EA", required: true }] })}><Plus /> Input</Button>
        </div>
        <div className="mt-3 space-y-2">
          {d.inputs.map((inp, i) => (
            <div key={i} className="grid items-end gap-2 rounded-xl border p-2 sm:grid-cols-[1fr_1.4fr_90px_110px_auto_auto]">
              <Field label="Variable"><Input value={inp.key} onChange={(e) => setD({ ...d, inputs: d.inputs.map((x, k) => (k === i ? { ...x, key: slug(e.target.value) } : x)) })} className="font-mono text-xs" /></Field>
              <Field label="Label"><Input value={inp.label} onChange={(e) => setD({ ...d, inputs: d.inputs.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)) })} /></Field>
              <Field label="Unit"><Input value={inp.unit} onChange={(e) => setD({ ...d, inputs: d.inputs.map((x, k) => (k === i ? { ...x, unit: e.target.value.toUpperCase() } : x)) })} /></Field>
              <Field label="Default"><Input type="number" step="any" value={inp.defaultValue ?? ""} onChange={(e) => setD({ ...d, inputs: d.inputs.map((x, k) => (k === i ? { ...x, defaultValue: e.target.value === "" ? null : Number(e.target.value) } : x)) })} placeholder="none" /></Field>
              <label className="flex h-10 items-center gap-1.5 text-xs">
                <input type="radio" name="primary" checked={d.primaryInput === inp.key} onChange={() => setD({ ...d, primaryInput: inp.key })} /> Primary
              </label>
              <Button variant="ghost" size="icon" aria-label="Remove input" disabled={d.inputs.length === 1} onClick={() => setD({ ...d, inputs: d.inputs.filter((_, k) => k !== i) })}><Trash2 /></Button>
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold">Derived values</h3>
            <p className="text-xs text-muted-foreground">Calculated from inputs, e.g. <code>squares = roof_area_sf / 100</code>, <code>panels = ceil(length / panel_width)</code>.</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setD({ ...d, derived: [...d.derived, { key: `calc_${d.derived.length + 1}`, label: "Calculated value", formula: d.primaryInput }] })}><Plus /> Derived</Button>
        </div>
        <div className="mt-2 space-y-2">
          {d.derived.map((dv, i) => {
            const allowed = [...d.inputs.map((x) => x.key), ...d.derived.slice(0, i).map((x) => x.key)];
            const err = formulaError(dv.formula, allowed);
            return (
              <div key={i} className="grid items-end gap-2 rounded-xl border p-2 sm:grid-cols-[1fr_1.2fr_2fr_auto]">
                <Field label="Variable"><Input value={dv.key} className="font-mono text-xs" onChange={(e) => setD({ ...d, derived: d.derived.map((x, k) => (k === i ? { ...x, key: slug(e.target.value) } : x)) })} /></Field>
                <Field label="Label"><Input value={dv.label} onChange={(e) => setD({ ...d, derived: d.derived.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)) })} /></Field>
                <Field label="Formula" error={err}><Input value={dv.formula} className="font-mono text-xs" onChange={(e) => setD({ ...d, derived: d.derived.map((x, k) => (k === i ? { ...x, formula: e.target.value } : x)) })} /></Field>
                <Button variant="ghost" size="icon" aria-label="Remove derived" onClick={() => setD({ ...d, derived: d.derived.filter((_, k) => k !== i) })}><Trash2 /></Button>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">Formula functions: ceil, floor, round(x, digits), roundup(x, step), min, max, abs, sqrt, if(cond, a, b). Operators + − × ÷ ^ and comparisons. No code execution — formulas are parsed safely.</p>
      </section>

      {/* Components */}
      <section className="rounded-2xl border bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Components</h2>
            <p className="text-xs text-muted-foreground">Variables available: {vars.map((v) => <code key={v} className="mr-1 rounded bg-steel px-1">{v}</code>)}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {COST_TYPES.map((t) => (
              <Button key={t} size="xs" variant="outline" onClick={() => addComponent(t)}><Plus /> {t.toLowerCase()}</Button>
            ))}
            <Button size="xs" variant="outline" onClick={() => setSubPickerFor(-1)}><Layers /> nested assembly</Button>
          </div>
        </div>
        {d.components.length === 0 && <p className="mt-4 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Add materials, labor, equipment, subcontractors or allowances.</p>}
        <div className="mt-3 space-y-3">
          {d.components.map((c, i) => {
            const err = formulaError(c.quantityFormula, vars);
            return (
              <div key={i} className="rounded-xl border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-steel px-2 py-0.5 text-[11px] font-bold tracking-wide">{c.subAssemblyLineageId ? "NESTED" : c.costType}</span>
                  <Input value={c.name} onChange={(e) => setComp(i, { name: e.target.value })} className="h-8 max-w-sm flex-1 font-medium" aria-label="Component name" />
                  <Input value={c.key} onChange={(e) => setComp(i, { key: slug(e.target.value) })} className="h-8 w-32 font-mono text-xs" aria-label="Component key" />
                  <div className="ml-auto flex">
                    <Button variant="ghost" size="icon-sm" aria-label="Move up" disabled={i === 0} onClick={() => setD({ ...d, components: move(d.components, i, -1) })}><ArrowUp /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Move down" disabled={i === d.components.length - 1} onClick={() => setD({ ...d, components: move(d.components, i, 1) })}><ArrowDown /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Remove component" onClick={() => setD({ ...d, components: d.components.filter((_, k) => k !== i) })}><Trash2 /></Button>
                  </div>
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-[2fr_1.6fr_90px_90px]">
                  {c.subAssemblyLineageId ? (
                    <Field label="Nested assembly">
                      <div className="flex h-10 items-center gap-2 rounded-lg border px-3 text-sm"><Layers className="size-4" /> {c.subAssemblyName ?? "Assembly"}</div>
                    </Field>
                  ) : c.costType === "LABOR" ? (
                    <Field label="Labor role">
                      <Select value={c.laborRoleId ?? undefined} onValueChange={(v) => setComp(i, { laborRoleId: v })}>
                        <SelectTrigger aria-label="Labor role" className="w-full"><SelectValue placeholder="Choose role" /></SelectTrigger>
                        <SelectContent>{laborRoles.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}{r.isCompany ? " (company)" : ""}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                  ) : (
                    <Field label="Cost item">
                      <button type="button" onClick={() => setItemPickerFor(i)} className="flex h-10 w-full items-center gap-2 truncate rounded-lg border px-3 text-left text-sm hover:bg-steel/50">
                        <Search className="size-4 shrink-0 text-muted-foreground" /> <span className="truncate">{c.costItemName ?? (c.costItemId ? "Linked item" : "Link a catalog item (or leave as PRICE REQUIRED)")}</span>
                      </button>
                    </Field>
                  )}
                  <Field label={c.subAssemblyLineageId ? "Multiplier formula" : "Quantity formula"} error={err}>
                    <Input value={c.quantityFormula} onChange={(e) => setComp(i, { quantityFormula: e.target.value })} className="font-mono text-xs" />
                  </Field>
                  <Field label="Unit"><UnitSelect value={c.unit} onChange={(v) => setComp(i, { unit: v })} /></Field>
                  {c.costType === "MATERIAL" && !c.subAssemblyLineageId ? (
                    <Field label="Waste %"><Input type="number" min={0} max={100} step="any" value={c.wastePercent} onChange={(e) => setComp(i, { wastePercent: Number(e.target.value) })} /></Field>
                  ) : c.costType === "LABOR" && c.unit !== "HR" && !c.subAssemblyLineageId ? (
                    <Field label={`Hours / ${c.unit}`}><Input type="number" min={0} step="any" value={c.hoursPerUnit ?? ""} placeholder="required" onChange={(e) => setComp(i, { hoursPerUnit: e.target.value === "" ? null : Number(e.target.value) })} /></Field>
                  ) : (
                    <span />
                  )}
                </div>
                {c.subAssemblyLineageId && (
                  <div className="mt-2 rounded-lg bg-steel/50 p-2 text-xs">
                    <div className="mb-1 font-medium">Nested inputs (formulas in this assembly&apos;s variables)</div>
                    <SubInputs value={c.subAssemblyInputs ?? {}} onChange={(v) => setComp(i, { subAssemblyInputs: v })} vars={vars} />
                  </div>
                )}
                <div className="mt-2 flex flex-wrap gap-4 text-xs">
                  <label className="flex items-center gap-1.5"><Checkbox checked={c.isOptional} onCheckedChange={(v) => setComp(i, { isOptional: v === true, defaultEnabled: v === true ? false : true })} /> Optional</label>
                  {c.isOptional && <label className="flex items-center gap-1.5"><Checkbox checked={c.defaultEnabled} onCheckedChange={(v) => setComp(i, { defaultEnabled: v === true })} /> Enabled by default</label>}
                  {c.costType === "MATERIAL" && <label className="flex items-center gap-1.5"><Checkbox checked={!!c.roundUp} onCheckedChange={(v) => setComp(i, { roundUp: v === true })} /> Round up to whole units</label>}
                  {c.costType === "LABOR" && <label className="flex items-center gap-1.5"><Checkbox checked={!!c.applyWasteToLabor} onCheckedChange={(v) => setComp(i, { applyWasteToLabor: v === true })} /> Labor uses waste</label>}
                  <Input value={c.notes ?? ""} placeholder="Notes" onChange={(e) => setComp(i, { notes: e.target.value })} className="h-7 max-w-xs text-xs" />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Modifiers */}
      <ModifiersEditor modifiers={d.modifiers} componentKeys={d.components.map((c) => c.key)} onChange={(m) => setD({ ...d, modifiers: m })} />

      {/* Test calculation */}
      <section className="rounded-2xl border bg-white p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold">Preview & Test Calculation</h2>
            <p className="text-xs text-muted-foreground">Runs the real Cost Engine with {mode === "company" ? "your company's" : "available"} cost data.</p>
          </div>
          <Button variant="outline" onClick={runTest} disabled={testing}>{testing ? <Loader2 className="animate-spin" /> : <Calculator />} Test calculation</Button>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {d.inputs.map((inp) => (
            <Field key={inp.key} label={`${inp.label} (${inp.unit})`}>
              <Input type="number" step="any" value={testInputs[inp.key] ?? ""} onChange={(e) => setTestInputs({ ...testInputs, [inp.key]: e.target.value === "" ? null : Number(e.target.value) })} />
            </Field>
          ))}
          {d.modifiers.map((m) => (
            <Field key={m.key} label={m.label}>
              <Select value={testMods[m.key] ?? m.options.find((o) => o.isDefault)?.key ?? m.options[0]?.key} onValueChange={(v) => setTestMods({ ...testMods, [m.key]: v })}>
                <SelectTrigger aria-label={`Test option: ${m.label}`} className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{m.options.map((o) => <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          ))}
        </div>
        {result && (
          <div className="mt-4 space-y-3">
            {Object.keys(result.variables).length > 0 && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {d.derived.map((dv) => <span key={dv.key}>{dv.label}: <strong className="text-foreground tabular">{result.variables[dv.key] !== undefined ? num(result.variables[dv.key], 4) : "—"}</strong></span>)}
              </div>
            )}
            <div tabIndex={0} className="overflow-x-auto rounded-xl border">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-steel/60 text-[11px] text-muted-foreground">
                  <tr><th className="px-3 py-2 text-left">Component</th><th className="px-3 py-2 text-right">Base qty</th><th className="px-3 py-2 text-right">With waste</th><th className="px-3 py-2 text-right">Unit cost</th><th className="px-3 py-2 text-right">Hours</th><th className="px-3 py-2 text-right">Cost</th></tr>
                </thead>
                <tbody className="divide-y">
                  {result.components.map((c) => (
                    <tr key={c.key} className={cn(c.status === "DISABLED" && "opacity-50")}>
                      <td className="px-3 py-2"><div className="font-medium">{c.name}</div>{c.issues.map((x, k) => <div key={k} className="text-xs font-semibold text-amber-700">{x.message}</div>)}{c.usesDemoData && <DemoBadge />}</td>
                      <td className="px-3 py-2 text-right tabular">{c.baseQuantity !== null ? `${num(c.baseQuantity, 4)} ${c.unit}` : "—"}</td>
                      <td className="px-3 py-2 text-right tabular">{c.quantity !== null ? `${num(c.quantity, 4)}` : "—"}</td>
                      <td className="px-3 py-2 text-right tabular">{c.unitCost !== null ? unitMoney(c.unitCost) : c.laborRate !== null ? `${unitMoney(c.laborRate)}/hr` : "—"}</td>
                      <td className="px-3 py-2 text-right tabular">{c.laborHours !== null ? num(c.laborHours, 2) : ""}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular">{c.status === "COMPLETE" ? money(c.cost.direct) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-6 text-sm"><span>Labor hours <strong className="tabular">{num(result.totals.laborHours, 2)}</strong></span><span>Direct cost <strong className="tabular">{money(result.totals.direct)}</strong></span></div>
          </div>
        )}
      </section>

      <div className="sticky bottom-20 z-10 flex flex-col gap-2 rounded-2xl border bg-white/95 p-3 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-end lg:bottom-4">
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger aria-label="Save as status" className="w-full sm:w-44"><SelectValue /></SelectTrigger>
          <SelectContent>{statuses.map((s) => <SelectItem key={s} value={s}>{s.replace(/_/g, " ").toLowerCase()}</SelectItem>)}</SelectContent>
        </Select>
        <Button variant="brand" size="lg" onClick={save} disabled={saving}>{saving ? <Loader2 className="animate-spin" /> : <Save />} {existingId ? "Save new version" : "Save assembly"}</Button>
      </div>

      <ItemPicker
        open={itemPickerFor !== null}
        onOpenChange={(o) => !o && setItemPickerFor(null)}
        costType={itemPickerFor !== null ? d.components[itemPickerFor]?.costType : undefined}
        onPick={(it) => {
          if (itemPickerFor === null) return;
          const c = d.components[itemPickerFor];
          setComp(itemPickerFor, { costItemId: it.id, costItemName: it.name, unit: c.unit || it.defaultUnit, name: c.name.startsWith("New ") ? it.name : c.name });
          setItemPickerFor(null);
        }}
      />
      <AssemblyPickerDialog
        open={subPickerFor !== null}
        onOpenChange={(o) => !o && setSubPickerFor(null)}
        title="Nest an assembly"
        onPick={(a) => {
          let key = slug(a.code);
          let n = 1;
          while (d.components.some((c) => c.key === key)) key = `${slug(a.code)}_${++n}`;
          setD({
            ...d,
            components: [...d.components, { key, name: a.name, costType: "MATERIAL", subAssemblyLineageId: a.lineageId, subAssemblyName: a.name, subAssemblyInputs: {}, quantityFormula: "1", unit: "EA", wastePercent: 0, isOptional: false, defaultEnabled: true }],
          });
          setSubPickerFor(null);
        }}
      />
    </div>
  );
}

function move<T>(arr: T[], i: number, dir: number): T[] {
  const copy = [...arr];
  const [x] = copy.splice(i, 1);
  copy.splice(i + dir, 0, x);
  return copy;
}

function Field({ label, children, error }: { label: string; children: React.ReactNode; error?: string | null }) {
  return (
    <div className="space-y-1">
      <div className="text-[11px] font-medium text-muted-foreground">{label}</div>
      {children}
      {error && <div className="text-[11px] font-medium text-destructive">{error}</div>}
    </div>
  );
}

function UnitSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const known = STANDARD_UNITS.some((u) => u.code === value);
  return (
    <Select value={known ? value : "__custom"} onValueChange={(v) => onChange(v === "__custom" ? value : v)}>
      <SelectTrigger aria-label="Unit" className="w-full"><SelectValue>{value}</SelectValue></SelectTrigger>
      <SelectContent>
        {STANDARD_UNITS.map((u) => <SelectItem key={u.code} value={u.code}>{u.code} — {u.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function SubInputs({ value, onChange, vars }: { value: Record<string, string>; onChange: (v: Record<string, string>) => void; vars: string[] }) {
  const [k, setK] = useState("");
  return (
    <div className="space-y-1">
      {Object.entries(value).map(([key, f]) => (
        <div key={key} className="flex items-center gap-2">
          <code className="w-32 truncate">{key}</code> =
          <Input value={f} className="h-7 font-mono text-xs" onChange={(e) => onChange({ ...value, [key]: e.target.value })} />
          <Button variant="ghost" size="icon-xs" aria-label="Remove" onClick={() => { const n = { ...value }; delete n[key]; onChange(n); }}><Trash2 /></Button>
        </div>
      ))}
      <div className="flex gap-2">
        <Input value={k} placeholder="nested input key (e.g. area_sf)" className="h-7 text-xs" onChange={(e) => setK(e.target.value.toLowerCase())} />
        <Button size="xs" variant="outline" disabled={!k} onClick={() => { onChange({ ...value, [k]: vars[0] ?? "1" }); setK(""); }}><Plus /> Map</Button>
      </div>
    </div>
  );
}

function ItemPicker({ open, onOpenChange, onPick, costType }: { open: boolean; onOpenChange: (o: boolean) => void; onPick: (i: { id: string; name: string; defaultUnit: string }) => void; costType?: string }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ id: string; name: string; itemCode: string; defaultUnit: string; costType: string; isCompany: boolean }[]>([]);
  const [loading, setLoading] = useState(false);
  const search = async (text: string) => {
    setQ(text);
    if (text.trim().length < 2) return setResults([]);
    setLoading(true);
    try {
      const r = await fetch(`/api/catalog/items?q=${encodeURIComponent(text)}${costType ? `&costType=${costType}` : ""}&limit=20`);
      if (r.ok) setResults((await r.json()).results);
    } finally {
      setLoading(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-hidden sm:max-w-lg">
        <DialogHeader><DialogTitle>Link a cost item</DialogTitle><DialogDescription>Prices come from this item&apos;s company cost, observations or references.</DialogDescription></DialogHeader>
        <Input autoFocus placeholder="Search items" value={q} onChange={(e) => search(e.target.value)} />
        <ul className="max-h-[55dvh] space-y-1 overflow-y-auto">
          {loading && <li className="p-2 text-sm text-muted-foreground">Searching…</li>}
          {results.map((r) => (
            <li key={r.id}>
              <button type="button" className="w-full rounded-lg border px-3 py-2 text-left text-sm hover:bg-steel/60" onClick={() => onPick(r)}>
                <div className="font-medium">{r.name}</div>
                <div className="text-xs text-muted-foreground">{r.itemCode} · {r.costType.toLowerCase()} · per {r.defaultUnit}{r.isCompany ? " · company" : ""}</div>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function ModifiersEditor({ modifiers, componentKeys, onChange }: { modifiers: DraftModifier[]; componentKeys: string[]; onChange: (m: DraftModifier[]) => void }) {
  const upd = (i: number, m: DraftModifier) => onChange(modifiers.map((x, k) => (k === i ? m : x)));
  return (
    <section className="rounded-2xl border bg-white p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold">Modifiers</h2>
          <p className="text-xs text-muted-foreground">Conditions like pitch, stories, access or occupied property. Each option only affects the costs it logically changes.</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => onChange([...modifiers, { key: `modifier_${modifiers.length + 1}`, label: "New modifier", options: [{ key: "standard", label: "Standard", isDefault: true, effects: [] }] }])}><Plus /> Modifier</Button>
      </div>
      <div className="mt-3 space-y-3">
        {modifiers.map((m, i) => (
          <div key={i} className="rounded-xl border p-3">
            <div className="flex items-center gap-2">
              <Input value={m.label} className="h-8 max-w-xs font-medium" onChange={(e) => upd(i, { ...m, label: e.target.value })} aria-label="Modifier label" />
              <Input value={m.key} className="h-8 w-36 font-mono text-xs" onChange={(e) => upd(i, { ...m, key: slug(e.target.value) })} aria-label="Modifier key" />
              <Button className="ml-auto" variant="ghost" size="icon-sm" aria-label="Remove modifier" onClick={() => onChange(modifiers.filter((_, k) => k !== i))}><Trash2 /></Button>
            </div>
            <div className="mt-2 space-y-2">
              {m.options.map((o, oi) => (
                <div key={oi} className="rounded-lg bg-steel/40 p-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Input value={o.label} className="h-8 max-w-xs" onChange={(e) => upd(i, { ...m, options: m.options.map((x, k) => (k === oi ? { ...x, label: e.target.value, key: x.key || slug(e.target.value) } : x)) })} aria-label="Option label" />
                    <Input value={o.key} className="h-8 w-32 font-mono text-xs" onChange={(e) => upd(i, { ...m, options: m.options.map((x, k) => (k === oi ? { ...x, key: slug(e.target.value) } : x)) })} aria-label="Option key" />
                    <label className="flex items-center gap-1 text-xs"><input type="radio" checked={!!o.isDefault} onChange={() => upd(i, { ...m, options: m.options.map((x, k) => ({ ...x, isDefault: k === oi })) })} /> default</label>
                    <Button size="xs" variant="outline" onClick={() => upd(i, { ...m, options: m.options.map((x, k) => (k === oi ? { ...x, effects: [...x.effects, { target: "LABOR_HOURS", operation: "MULTIPLY", value: 1.15 }] } : x)) })}><Plus /> effect</Button>
                    <Button size="icon-xs" variant="ghost" aria-label="Remove option" disabled={m.options.length === 1} onClick={() => upd(i, { ...m, options: m.options.filter((_, k) => k !== oi) })}><Trash2 /></Button>
                  </div>
                  {o.effects.map((e, ei) => {
                    const setE = (patch: Partial<typeof e>) => upd(i, { ...m, options: m.options.map((x, k) => (k === oi ? { ...x, effects: x.effects.map((y, z) => (z === ei ? { ...y, ...patch } : y)) } : x)) });
                    return (
                      <div key={ei} className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-2 text-xs">
                        <Select value={e.target} onValueChange={(v) => setE({ target: v as typeof e.target })}>
                          <SelectTrigger aria-label="Modifier effect target" className="h-7 w-44 bg-white text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>{["LABOR_HOURS", "MATERIAL_QUANTITY", "WASTE_PERCENT", "MATERIAL_COST", "EQUIPMENT_COST", "SUBCONTRACTOR_COST", "COMPONENT_QUANTITY"].map((t) => <SelectItem key={t} value={t}>{t.toLowerCase().replace(/_/g, " ")}</SelectItem>)}</SelectContent>
                        </Select>
                        <Select value={e.operation} onValueChange={(v) => setE({ operation: v as "MULTIPLY" | "ADD" })}>
                          <SelectTrigger aria-label="Modifier effect operation" className="h-7 w-24 bg-white text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent><SelectItem value="MULTIPLY">× multiply</SelectItem><SelectItem value="ADD">+ add</SelectItem></SelectContent>
                        </Select>
                        <Input type="number" step="any" className="h-7 w-20 bg-white text-xs" value={e.value} onChange={(ev) => setE({ value: Number(ev.target.value) })} />
                        <Select value={e.componentKeys?.[0] ?? "__all"} onValueChange={(v) => setE({ componentKeys: v === "__all" ? undefined : [v] })}>
                          <SelectTrigger aria-label="Components affected" className="h-7 w-40 bg-white text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent><SelectItem value="__all">all relevant components</SelectItem>{componentKeys.map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}</SelectContent>
                        </Select>
                        <Button size="icon-xs" variant="ghost" aria-label="Remove effect" onClick={() => upd(i, { ...m, options: m.options.map((x, k) => (k === oi ? { ...x, effects: x.effects.filter((_, z) => z !== ei) } : x)) })}><Trash2 /></Button>
                      </div>
                    );
                  })}
                </div>
              ))}
              <Button size="xs" variant="ghost" onClick={() => upd(i, { ...m, options: [...m.options, { key: `option_${m.options.length + 1}`, label: "New option", effects: [] }] })}><Plus /> Option</Button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
