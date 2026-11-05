"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  ClipboardCheck,
  Copy,
  FileSignature,
  FileText,
  Loader2,
  MapPin,
  MoreHorizontal,
  Plus,
  Save,
  Shapes,
  Trash2,
  TrendingUp,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AssemblyPickerDialog } from "@/components/app/assembly-picker";
import { NumberCell } from "@/components/app/number-cell";
import { DemoBadge, StatusBadge } from "@/components/app/status-badge";
import {
  addAssemblyToEstimateAction,
  addEstimateItemAction,
  deleteEstimateAction,
  duplicateEstimateAction,
  removeEstimateItemAction,
  saveEstimateAsTemplateAction,
  saveItemToCatalogAction,
  updateEstimateDetailsAction,
  updateEstimateItemAction,
} from "@/lib/actions/estimates";
import { createProposalAction } from "@/lib/actions/proposals";
import type { ComputedEstimate, EstimateItemView } from "@/lib/data/estimates";
import type { PriceIntelligence } from "@/lib/data/intelligence";
import type { ReviewSuggestion } from "@/lib/engine";
import { COST_TYPES } from "@/lib/engine";
import { clientName, date, money } from "@/lib/format";
import { TRADES } from "@/lib/trades";
import { cn } from "@/lib/utils";
import { AssemblyLine } from "./assembly-line";
import { SummaryPanel } from "./summary-panel";
import { IntelligencePanel, ReviewPanel } from "./panels";

const STATUSES = ["DRAFT", "READY", "SENT", "VIEWED", "ACCEPTED", "DECLINED", "WON", "LOST"];

interface Props {
  computed: ComputedEstimate;
  project: { id: string; name: string; status: string; addressLine1: string | null; city: string | null; state: string | null; postalCode: string | null };
  client: { id: string; firstName: string | null; lastName: string | null; companyName: string | null; email: string | null; phone: string | null } | null;
  proposals: { id: string; proposalNumber: string; status: string; total: number; createdAt: Date }[];
  suggestions: ReviewSuggestion[];
  intelligence: PriceIntelligence | null;
  files: { id: string; fileName: string; purpose: string; mimeType: string }[];
  canEdit: boolean;
  entitlements: { review: boolean; intelligence: boolean; companyCatalog: boolean };
}

export function EstimateWorkspace({ computed, project, client, proposals, suggestions, intelligence, files, canEdit, entitlements }: Props) {
  const router = useRouter();
  const search = useSearchParams();
  const [tab, setTab] = useState<"estimate" | "review" | "intelligence" | "details">((search.get("tab") as "estimate") ?? "estimate");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [itemOpen, setItemOpen] = useState(false);
  const [proposalOpen, setProposalOpen] = useState(false);
  const [pending, start] = useTransition();
  const e = computed.estimate;
  const address = [project.addressLine1, project.city, project.state, project.postalCode].filter(Boolean).join(", ");
  const lines = computed.sections.reduce((a, s) => a + s.assemblies.length + s.items.length, 0);

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, msg?: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? "Failed");
      else {
        if (msg) toast.success(msg);
        router.refresh();
      }
    });

  return (
    <div className="mx-auto max-w-[1500px] px-3 py-5 pb-40 sm:px-6 lg:pb-8">
      {/* Header */}
      <div className="rounded-2xl border bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="font-semibold tracking-widest uppercase">Estimate {e.estimateNumber}</span>
              <span>· created {date(e.createdAt)}</span>
              {e.usesDemoData && <DemoBadge />}
            </div>
            <InlineTitle value={e.title} disabled={!canEdit} onSave={(title) => act(() => updateEstimateDetailsAction(e.id, { title }), "Saved")} />
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <Link href={`/app/projects/${project.id}`} className="hover:text-foreground">Project: <span className="font-medium text-foreground">{project.name}</span></Link>
              <span className="flex items-center gap-1"><User className="size-3.5" /> {client ? <Link href={`/app/clients/${client.id}`} className="hover:underline">{clientName(client)}</Link> : "No client"}</span>
              {address && <span className="flex items-center gap-1"><MapPin className="size-3.5" /> {address}</span>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={e.status} disabled={!canEdit} onValueChange={(status) => act(() => updateEstimateDetailsAction(e.id, { status }), "Status updated")}>
              <SelectTrigger aria-label="Estimate status" className="w-36"><SelectValue>{<StatusBadge status={e.status} />}</SelectValue></SelectTrigger>
              <SelectContent>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s}><StatusBadge status={s} /></SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="brand" onClick={() => setProposalOpen(true)} disabled={!canEdit || lines === 0}>
              <FileSignature /> Create Proposal
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions"><MoreHorizontal /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild><a href={`/api/estimates/${e.id}/csv`}><FileText /> Export CSV</a></DropdownMenuItem>
                <DropdownMenuItem asChild><Link href={`/app/new?project=${project.id}`}><Plus /> New estimate for this project</Link></DropdownMenuItem>
                {canEdit && (
                  <DropdownMenuItem
                    onSelect={() =>
                      start(async () => {
                        const res = await duplicateEstimateAction(e.id);
                        if (!res.ok) toast.error(res.error);
                        else router.push(`/app/estimates/${res.data!.estimateId}`);
                      })
                    }
                  >
                    <Copy /> Duplicate estimate
                  </DropdownMenuItem>
                )}
                {canEdit && (
                  <DropdownMenuItem
                    onSelect={() => {
                      const name = prompt("Template name", e.title);
                      if (!name) return;
                      start(async () => {
                        const res = await saveEstimateAsTemplateAction(e.id, name);
                        if (!res.ok) toast.error(res.error);
                        else toast.success("Saved as a company template");
                      });
                    }}
                  >
                    <Save /> Save as template
                  </DropdownMenuItem>
                )}
                {canEdit && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => {
                        if (!confirm("Delete this estimate? This can't be undone.")) return;
                        start(async () => {
                          const res = await deleteEstimateAction(e.id);
                          if (!res.ok) toast.error(res.error);
                          else router.push(`/app/projects/${project.id}`);
                        });
                      }}
                    >
                      <Trash2 /> Delete estimate
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        {proposals.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2 border-t pt-3 text-sm">
            {proposals.map((p) => (
              <Link key={p.id} href={`/app/proposals/${p.id}`} className="inline-flex items-center gap-2 rounded-full border px-3 py-1 hover:bg-steel/60">
                <FileSignature className="size-3.5" /> {p.proposalNumber} · {money(p.total, { cents: false })} <StatusBadge status={p.status} />
              </Link>
            ))}
          </div>
        )}
      </div>

      {computed.totals.incompleteItems > 0 && (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>
            <strong>{computed.totals.incompleteItems} item{computed.totals.incompleteItems === 1 ? "" : "s"} need information.</strong> Lines marked PRICE REQUIRED, MEASUREMENT REQUIRED or PRODUCTIVITY REQUIRED are excluded from totals until you complete them — Industry never substitutes zero or a guess.
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          <div className="flex gap-1 overflow-x-auto rounded-xl border bg-white p-1" role="tablist">
            {[
              { k: "estimate", l: "Estimate", icon: Shapes },
              { k: "review", l: `Review My Estimate${entitlements.review && suggestions.length ? ` (${suggestions.length})` : ""}`, icon: ClipboardCheck },
              { k: "intelligence", l: "Is my price right?", icon: TrendingUp },
              { k: "details", l: "Notes & files", icon: FileText },
            ].map((t) => (
              <button
                key={t.k}
                role="tab"
                aria-selected={tab === t.k}
                onClick={() => setTab(t.k as typeof tab)}
                className={cn("flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap", tab === t.k ? "bg-navy text-white" : "text-muted-foreground hover:bg-muted")}
              >
                <t.icon className="size-4" /> {t.l}
              </button>
            ))}
          </div>

          {tab === "estimate" && (
            <>
              {computed.sections.length === 0 && (
                <div className="rounded-2xl border border-dashed bg-white p-10 text-center text-muted-foreground">No scopes yet. Add an assembly from the catalog.</div>
              )}
              {computed.sections.map((s) => (
                <section key={s.id} className="overflow-hidden rounded-2xl border bg-white">
                  <header className="flex items-center justify-between border-b bg-steel/40 px-4 py-2.5">
                    <h2 className="font-display text-sm font-extrabold tracking-[0.15em] text-navy uppercase">{s.name}</h2>
                    <div className="text-right text-xs text-muted-foreground">
                      Direct <span className="font-semibold text-foreground tabular">{money(s.direct)}</span> · Price <span className="font-semibold text-navy tabular">{money(s.sellingPrice)}</span>
                    </div>
                  </header>
                  <div className="hidden grid-cols-[minmax(0,2.4fr)_90px_repeat(4,minmax(0,1fr))_minmax(0,1.1fr)_minmax(0,1.1fr)] gap-2 border-b px-3 py-1.5 text-[11px] font-medium text-muted-foreground lg:grid">
                    <span className="pl-9">Description</span>
                    <span className="text-right">Quantity</span>
                    <span className="text-right">Material</span>
                    <span className="text-right">Labor</span>
                    <span className="text-right">Equipment</span>
                    <span className="text-right">Sub / allow.</span>
                    <span className="text-right">Direct cost</span>
                    <span className="text-right">Selling price</span>
                  </div>
                  {s.assemblies.map((a) => (
                    <AssemblyLine key={a.id} line={a} projectId={project.id} canEdit={canEdit} canSaveToCatalog={entitlements.companyCatalog} />
                  ))}
                  {s.items.map((i) => (
                    <ItemLine key={i.id} item={i} canEdit={canEdit} onChanged={() => router.refresh()} />
                  ))}
                </section>
              ))}
              {canEdit && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button variant="outline" className="border-dashed" onClick={() => setPickerOpen(true)}>
                    <Shapes /> Add assembly from catalog
                  </Button>
                  <Button variant="outline" className="border-dashed" onClick={() => setItemOpen(true)}>
                    <Plus /> Add custom line item
                  </Button>
                </div>
              )}
            </>
          )}
          {tab === "review" && <ReviewPanel estimateId={e.id} suggestions={suggestions} canEdit={canEdit} entitled={entitlements.review} />}
          {tab === "intelligence" && <IntelligencePanel data={intelligence} entitled={entitlements.intelligence} estimateId={e.id} />}
          {tab === "details" && <DetailsTab estimate={computed.estimate} files={files} canEdit={canEdit} />}
        </div>
        <SummaryPanel estimate={e} totals={computed.totals} canEdit={canEdit} />
      </div>

      <AssemblyPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        title="Add an assembly to this estimate"
        onPick={async (a) => {
          const res = await addAssemblyToEstimateAction(e.id, a.id);
          if (!res.ok) toast.error(res.error);
          else {
            toast.success(`Added ${a.name}. Enter its measurements.`);
            setPickerOpen(false);
            router.refresh();
          }
        }}
      />
      <ItemDialog open={itemOpen} onOpenChange={setItemOpen} estimateId={e.id} onSaved={() => router.refresh()} />
      <ProposalDialog open={proposalOpen} onOpenChange={setProposalOpen} estimateId={e.id} total={computed.totals.customerPrice} incomplete={computed.totals.incompleteItems} demo={computed.totals.usesDemoData} />
      {pending && <div className="fixed top-3 right-3 z-50 rounded-full bg-navy p-2 text-white shadow-lg"><Loader2 className="size-4 animate-spin" /></div>}
    </div>
  );
}

function InlineTitle({ value, onSave, disabled }: { value: string; onSave: (v: string) => void; disabled: boolean }) {
  const [v, setV] = useState(value);
  return (
    <input
      value={v}
      disabled={disabled}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v.trim() && v !== value && onSave(v.trim())}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      aria-label="Estimate title"
      className="w-full truncate rounded-md bg-transparent font-display text-2xl font-extrabold text-navy outline-none hover:bg-steel/60 focus:bg-steel/60 sm:text-3xl"
    />
  );
}

function ItemLine({ item, canEdit, onChanged }: { item: EstimateItemView; canEdit: boolean; onChanged: () => void }) {
  const [pending, start] = useTransition();
  const save = (patch: Partial<EstimateItemView>) =>
    start(async () => {
      const next = { ...item, ...patch };
      const res = await updateEstimateItemAction(item.id, {
        description: next.description,
        costType: next.costType,
        quantity: next.quantity,
        unit: next.unit,
        unitCost: next.unitCost,
        laborHours: next.laborHours,
        laborRate: next.laborRate,
        notes: next.notes,
      });
      if (!res.ok) toast.error(res.error);
      else onChanged();
    });
  const isLabor = item.costType === "LABOR";
  return (
    <div className="border-b px-3 py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-steel px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">CUSTOM</span>
        <span className="min-w-0 flex-1 truncate font-semibold text-navy">{item.description}</span>
        {!item.complete && <span className="rounded bg-amber-100 px-1.5 text-[11px] font-bold text-amber-800">{item.missing}</span>}
        {pending && <Loader2 className="size-3.5 animate-spin" />}
        <span className="text-sm font-semibold tabular">{money(item.cost.direct)}</span>
        <span className="w-24 text-right text-sm font-bold text-navy tabular">{money(item.sellingPrice)}</span>
        {canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label="Item actions"><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {!item.costItemId && (
                <DropdownMenuItem onSelect={() => start(async () => { const r = await saveItemToCatalogAction(item.id); if (!r.ok) toast.error(r.error); else { toast.success("Saved to your Company Cost Catalog"); onChanged(); } })}>
                  <Save /> Save to company catalog
                </DropdownMenuItem>
              )}
              <DropdownMenuItem variant="destructive" onSelect={() => start(async () => { const r = await removeEstimateItemAction(item.id); if (!r.ok) toast.error(r.error); else onChanged(); })}>
                <Trash2 /> Remove
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        {isLabor ? (
          <>
            <Field label="Labor hours"><NumberCell ariaLabel="Labor hours" value={item.laborHours} disabled={!canEdit} highlight={item.laborHours === null ? "required" : null} onCommit={(v) => save({ laborHours: v })} /></Field>
            <Field label="Rate ($/hr)"><NumberCell ariaLabel="Labor rate" value={item.laborRate} disabled={!canEdit} highlight={item.laborRate === null ? "required" : null} onCommit={(v) => save({ laborRate: v })} /></Field>
          </>
        ) : (
          <>
            <Field label={`Quantity (${item.unit})`}><NumberCell ariaLabel="Quantity" value={item.quantity} disabled={!canEdit} highlight={item.quantity === null ? "required" : null} onCommit={(v) => save({ quantity: v })} /></Field>
            <Field label={`Unit cost ($/${item.unit})`}><NumberCell ariaLabel="Unit cost" value={item.unitCost} disabled={!canEdit} highlight={item.unitCost === null ? "required" : null} onCommit={(v) => save({ unitCost: v })} /></Field>
          </>
        )}
        <div className="space-y-0.5"><div className="text-muted-foreground">Type</div><div className="py-1.5 font-medium">{item.costType.toLowerCase()}</div></div>
        <div className="space-y-0.5"><div className="text-muted-foreground">Source</div><div className="py-1.5">{item.priceSource ?? "Estimator"}</div></div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <div className="text-muted-foreground">{label}</div>
      <div className="rounded-md border bg-white">{children}</div>
    </div>
  );
}

function ItemDialog({ open, onOpenChange, estimateId, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; estimateId: string; onSaved: () => void }) {
  const [pending, start] = useTransition();
  const [f, setF] = useState({ description: "", costType: "MATERIAL", quantity: "", unit: "EA", unitCost: "", laborHours: "", laborRate: "", tradeKey: "general" });
  const n = (s: string) => (s.trim() === "" ? null : Number(s));
  const isLabor = f.costType === "LABOR";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add custom line item</DialogTitle>
          <DialogDescription>For anything not in the catalog. You can save it to your Company Cost Catalog afterward.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(ev) => {
            ev.preventDefault();
            start(async () => {
              const res = await addEstimateItemAction(estimateId, {
                description: f.description,
                costType: f.costType as "MATERIAL",
                quantity: isLabor ? null : n(f.quantity),
                unit: isLabor ? "HR" : f.unit,
                unitCost: isLabor ? null : n(f.unitCost),
                laborHours: isLabor ? n(f.laborHours) : null,
                laborRate: isLabor ? n(f.laborRate) : null,
                tradeKey: f.tradeKey,
              });
              if (!res.ok) toast.error(res.error);
              else {
                onOpenChange(false);
                setF({ ...f, description: "", quantity: "", unitCost: "", laborHours: "", laborRate: "" });
                onSaved();
              }
            });
          }}
        >
          <div className="space-y-1.5"><Label>Description</Label><Input required value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="e.g. Pergola kit (supplier quote)" /></div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label>Cost type</Label>
              <Select value={f.costType} onValueChange={(v) => setF({ ...f, costType: v })}>
                <SelectTrigger aria-label="Cost type" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{COST_TYPES.map((c) => <SelectItem key={c} value={c}>{c.toLowerCase()}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Section</Label>
              <Select value={f.tradeKey} onValueChange={(v) => setF({ ...f, tradeKey: v })}>
                <SelectTrigger aria-label="Section" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{TRADES.map((t) => <SelectItem key={t.key} value={t.key}>{t.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          {isLabor ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5"><Label>Labor hours</Label><Input type="number" step="any" min={0} value={f.laborHours} onChange={(e) => setF({ ...f, laborHours: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>Rate ($/hr)</Label><Input type="number" step="any" min={0} value={f.laborRate} onChange={(e) => setF({ ...f, laborRate: e.target.value })} /></div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1.5"><Label>Quantity</Label><Input type="number" step="any" min={0} value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>Unit</Label><Input value={f.unit} maxLength={12} onChange={(e) => setF({ ...f, unit: e.target.value.toUpperCase() })} /></div>
              <div className="space-y-1.5"><Label>Unit cost</Label><Input type="number" step="any" min={0} value={f.unitCost} onChange={(e) => setF({ ...f, unitCost: e.target.value })} placeholder="PRICE REQUIRED" /></div>
            </div>
          )}
          <Button type="submit" variant="brand" className="w-full" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Add line</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ProposalDialog({ open, onOpenChange, estimateId, total, incomplete, demo }: { open: boolean; onOpenChange: (o: boolean) => void; estimateId: string; total: number; incomplete: number; demo: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [useOptions, setUseOptions] = useState(false);
  const [options, setOptions] = useState([
    { tier: "GOOD" as const, name: "Good", description: "", price: Math.round(total) },
    { tier: "BETTER" as const, name: "Better", description: "", price: Math.round(total * 1.12) },
    { tier: "BEST" as const, name: "Best", description: "", price: Math.round(total * 1.25) },
  ]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create proposal</DialogTitle>
          <DialogDescription>Customer-facing scope and price. Material cost, labor cost, profit, markup and internal notes are never shown.</DialogDescription>
        </DialogHeader>
        {incomplete > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{incomplete} item{incomplete === 1 ? "" : "s"} still need information and are excluded from the total.</p>}
        {demo && <p className="flex items-center gap-2 rounded-lg bg-demo/10 px-3 py-2 text-sm"><DemoBadge /> This estimate uses demo pricing. Replace it with your costs before sending.</p>}
        <div className="rounded-xl border p-3">
          <div className="text-xs text-muted-foreground">Estimate customer price</div>
          <div className="font-display text-2xl font-extrabold text-navy tabular">{money(total)}</div>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={useOptions} onChange={(e) => setUseOptions(e.target.checked)} className="size-4 accent-[var(--navy)]" /> Offer Good / Better / Best options
        </label>
        {useOptions && (
          <div className="space-y-2">
            {options.map((o, i) => (
              <div key={o.tier} className="grid grid-cols-[70px_1fr_110px] items-center gap-2 rounded-lg border p-2">
                <span className="text-xs font-bold tracking-wider text-muted-foreground">{o.tier}</span>
                <Input value={o.name} onChange={(e) => setOptions(options.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} placeholder="Option name" />
                <Input type="number" min={0} value={o.price} onChange={(e) => setOptions(options.map((x, k) => (k === i ? { ...x, price: Number(e.target.value) } : x)))} />
                <Textarea className="col-span-3" rows={2} value={o.description} placeholder="What's different in this option (e.g. premium architectural shingles)" onChange={(e) => setOptions(options.map((x, k) => (k === i ? { ...x, description: e.target.value } : x)))} />
              </div>
            ))}
            <p className="text-xs text-muted-foreground">Tip: price Better/Best by duplicating this estimate with upgraded assemblies, then enter those totals here.</p>
          </div>
        )}
        <Button
          variant="brand"
          size="lg"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await createProposalAction(estimateId, useOptions ? options.map((o, i) => ({ ...o, isRecommended: i === 1 })) : []);
              if (!res.ok) toast.error(res.error);
              else router.push(`/app/proposals/${res.data!.proposalId}`);
            })
          }
        >
          {pending && <Loader2 className="animate-spin" />} <FileSignature /> Create proposal
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function DetailsTab({ estimate, files, canEdit }: { estimate: ComputedEstimate["estimate"]; files: Props["files"]; canEdit: boolean }) {
  const router = useRouter();
  const [notes, setNotes] = useState(estimate.internalNotes ?? "");
  const [pending, start] = useTransition();
  const interp = estimate.scopeInterpretation as { provider?: string; notes?: string[]; questions?: string[] } | null;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border bg-white p-4">
        <h3 className="font-semibold">Original description</h3>
        <p className="mt-1 text-sm whitespace-pre-wrap text-muted-foreground">{estimate.description ?? "—"}</p>
        {interp && (
          <p className="mt-2 text-xs text-muted-foreground">
            Scope interpretation: {interp.provider === "anthropic" ? "AI (validated against the catalog)" : "Industry keyword interpreter"}. AI never sets prices or quantities that aren&apos;t stated.
          </p>
        )}
      </div>
      <div className="rounded-2xl border bg-white p-4">
        <h3 className="font-semibold">Internal notes</h3>
        <p className="text-xs text-muted-foreground">Never shown on proposals.</p>
        <Textarea className="mt-2" rows={5} value={notes} disabled={!canEdit} onChange={(e) => setNotes(e.target.value)} />
        {canEdit && (
          <Button
            className="mt-2"
            variant="outline"
            disabled={pending}
            onClick={() => start(async () => { const r = await updateEstimateDetailsAction(estimate.id, { internalNotes: notes }); if (!r.ok) toast.error(r.error); else { toast.success("Notes saved"); router.refresh(); } })}
          >
            Save notes
          </Button>
        )}
      </div>
      <div className="rounded-2xl border bg-white p-4">
        <h3 className="font-semibold">Files</h3>
        {files.length === 0 ? (
          <p className="text-sm text-muted-foreground">No photos, plans or documents attached.</p>
        ) : (
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {files.map((f) => (
              <li key={f.id}>
                <a href={`/api/files/${f.id}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-steel/60">
                  <FileText className="size-4" /> <span className="truncate">{f.fileName}</span> <span className="ml-auto text-xs text-muted-foreground">{f.purpose.toLowerCase()}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
