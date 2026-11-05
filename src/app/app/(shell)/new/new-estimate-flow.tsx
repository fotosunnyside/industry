"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  FileText,
  Hammer,
  LayoutTemplate,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Ruler,
  ScrollText,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AssemblyPickerDialog } from "@/components/app/assembly-picker";
import { useSpeech } from "@/hooks/use-speech";
import { createEstimateAction, interpretScopeAction, scopeItemForAssemblyAction, templateScopeAction } from "@/lib/actions/estimates";
import { uploadScopeFilesAction, type UploadedFileInfo } from "@/lib/actions/uploads";
import type { ScopeProposalItem } from "@/lib/ai/interpret";
import type { ScopeInterpretation } from "@/lib/ai/schema";
import type { AnalysisResult } from "@/lib/ai/vision";
import { tradeLabel, tradeOrder } from "@/lib/trades";
import { cn } from "@/lib/utils";

const EXAMPLE = "Build approximately 240 LF of six-foot white vinyl privacy fence with two gates. Remove existing wood fence and haul away.";

interface Props {
  templates: { id: string; name: string; tradeKey: string; description: string | null; isCompany: boolean }[];
  clients: { id: string; name: string; address: string | null }[];
  initial: { description: string; templateId?: string; assemblyCode?: string; intent?: string; clientId?: string; project: { id: string; name: string } | null };
  ai: { configured: boolean; entitled: boolean };
  limit: { limit: number; used: number } | null;
}

type Item = ScopeProposalItem & { uid: string; source: "AI_SCOPE" | "KEYWORD_SCOPE" | "TEMPLATE" | "ESTIMATOR" };

const SOURCE_LABEL: Record<string, string> = {
  DESCRIPTION: "From description",
  DERIVED: "Calculated",
  DEFAULT: "Default",
  REQUIRED: "Needed",
  ESTIMATOR: "Entered",
};

export function NewEstimateFlow({ templates, clients, initial, ai, limit }: Props) {
  const router = useRouter();
  const [step, setStep] = useState<"describe" | "confirm">("describe");
  const [description, setDescription] = useState(initial.description);
  const [interpretation, setInterpretation] = useState<ScopeInterpretation | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [source, setSource] = useState<"DESCRIPTION" | "TEMPLATE" | "MANUAL" | "PLANS" | "PHOTOS">("DESCRIPTION");
  const [files, setFiles] = useState<UploadedFileInfo[]>([]);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [interpreting, startInterpret] = useTransition();
  const [creating, startCreate] = useTransition();
  const [uploading, setUploading] = useState<string | null>(null);
  const [projectName, setProjectName] = useState(initial.project?.name ?? "");
  const [clientMode, setClientMode] = useState<"existing" | "new" | "none">(initial.clientId ? "existing" : clients.length ? "existing" : "new");
  const [clientId, setClientId] = useState<string | undefined>(initial.clientId);
  const [newClient, setNewClient] = useState({ firstName: "", lastName: "", email: "", phone: "" });
  const [address, setAddress] = useState({ line1: "", city: "", state: "", postalCode: "" });
  const photoRef = useRef<HTMLInputElement>(null);
  const planRef = useRef<HTMLInputElement>(null);
  const scopeRef = useRef<HTMLInputElement>(null);
  const speech = useSpeech((t) => setDescription((cur) => (cur ? `${cur} ${t}` : t)));

  const limitReached = limit !== null && limit.used >= limit.limit;

  const toItems = (list: ScopeProposalItem[], src: Item["source"]) =>
    list.map((i) => ({ ...i, uid: `${i.assemblyCode}-${Math.random().toString(36).slice(2, 8)}`, source: src }));

  const runInterpret = (text = description) => {
    startInterpret(async () => {
      const res = await interpretScopeAction(text);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const d = res.data!;
      setInterpretation(d.interpretation);
      setItems(toItems(d.items, d.interpretation.provider === "anthropic" ? "AI_SCOPE" : "KEYWORD_SCOPE"));
      if (!projectName) setProjectName(d.interpretation.projectType === "Construction project" ? "New project" : d.interpretation.projectType);
      setSource((s) => (s === "PHOTOS" || s === "PLANS" ? s : "DESCRIPTION"));
      setStep("confirm");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  };

  const applyTemplate = (id: string, fromDialog = true) => {
    if (fromDialog) setTemplateOpen(false);
    startInterpret(async () => {
      const res = await templateScopeAction(id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setInterpretation(res.data!.interpretation);
      setItems(toItems(res.data!.items, "TEMPLATE"));
      if (!projectName) setProjectName(res.data!.name);
      setSource("TEMPLATE");
      setStep("confirm");
    });
  };

  // Deep links: ?template=… or ?assembly=… or ?intent=photos
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // One-time deep link from the URL on mount; work runs in a transition, not a render cascade.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (initial.templateId) applyTemplate(initial.templateId, false);
    else if (initial.assemblyCode) {
      startInterpret(async () => {
        const res = await scopeItemForAssemblyAction(initial.assemblyCode!);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        setItems(toItems([res.data!], "ESTIMATOR"));
        setProjectName(res.data!.name);
        setSource("MANUAL");
        setStep("confirm");
      });
    } else if (initial.intent === "photos") photoRef.current?.click();
    else if (initial.intent === "plans") planRef.current?.click();
    else if (initial.intent === "scope") scopeRef.current?.click();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const upload = async (purpose: "PHOTO" | "PLAN" | "SCOPE", list: FileList | null) => {
    if (!list?.length) return;
    const fd = new FormData();
    fd.set("purpose", purpose);
    for (const f of Array.from(list)) fd.append("files", f);
    setUploading(purpose);
    try {
      const res = await uploadScopeFilesAction(fd);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setFiles((cur) => [...cur, ...res.data!.files]);
      if (res.data!.text) setDescription((cur) => (cur ? `${cur}\n${res.data!.text}` : res.data!.text!));
      setAnalysis(res.data!.analysis);
      if (purpose === "PHOTO") setSource("PHOTOS");
      if (purpose === "PLAN") setSource("PLANS");
      toast.success(`${res.data!.files.length} file${res.data!.files.length > 1 ? "s" : ""} uploaded`);
    } finally {
      setUploading(null);
    }
  };

  const grouped = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const i of items) map.set(i.trade, [...(map.get(i.trade) ?? []), i]);
    return [...map.entries()].sort((a, b) => tradeOrder(a[0]) - tradeOrder(b[0]));
  }, [items]);

  const missing = items.filter((i) => i.selected).flatMap((i) => i.inputs.filter((inp) => inp.required && (inp.value === null || Number.isNaN(inp.value))).map((inp) => ({ item: i, input: inp })));

  const updateItem = (uid: string, fn: (i: Item) => Item) => setItems((cur) => cur.map((i) => (i.uid === uid ? fn(i) : i)));

  const build = () => {
    const selected = items.filter((i) => i.selected);
    if (selected.length === 0) {
      toast.error("Select at least one scope.");
      return;
    }
    if (!projectName.trim()) {
      toast.error("Give the project a name.");
      return;
    }
    startCreate(async () => {
      const res = await createEstimateAction({
        projectName: projectName.trim(),
        projectType: interpretation?.projectType,
        description: description || undefined,
        existingProjectId: initial.project?.id ?? null,
        clientId: clientMode === "existing" ? (clientId ?? null) : null,
        newClient: clientMode === "new" ? newClient : null,
        address,
        source,
        interpretation,
        scopes: selected.map((i) => ({
          assemblyId: i.assemblyId,
          inputs: Object.fromEntries(i.inputs.map((x) => [x.key, x.value === null || Number.isNaN(x.value) ? null : x.value])),
          modifierSelections: Object.fromEntries(i.modifiers.map((m) => [m.key, m.selected])),
          reason: i.reason.slice(0, 400),
          source: i.source,
        })),
        fileIds: files.map((f) => f.id),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Estimate built by the Industry Cost Engine.");
      router.push(`/app/estimates/${res.data!.estimateId}`);
    });
  };

  if (step === "describe") {
    return (
      <div className="space-y-6">
        {limit && (
          <div className={cn("rounded-xl border px-4 py-3 text-sm", limitReached ? "border-amber-300 bg-amber-50" : "bg-white")}>
            Free plan: {limit.used} of {limit.limit} estimates used this month.{" "}
            {limitReached && <Link href="/app/settings/subscription" className="font-semibold underline">Upgrade for unlimited estimates</Link>}
          </div>
        )}
        <div>
          <h1 className="font-display text-3xl font-extrabold text-navy sm:text-4xl">What are you estimating?</h1>
          <p className="mt-1 text-muted-foreground">
            {initial.project ? <>Adding an estimate to <strong>{initial.project.name}</strong>. </> : null}
            Describe the job like you&apos;d explain it to your crew. Industry finds the scopes — your costs set the price.
          </p>
        </div>
        <div className="rounded-2xl border bg-white p-4 shadow-sm sm:p-6">
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={`e.g. "${EXAMPLE}"`}
            className="min-h-44 resize-y rounded-xl border-input bg-steel/40 p-4 text-base leading-relaxed sm:text-lg"
            aria-label="Project description"
          />
          <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <Button type="button" variant={speech.listening ? "destructive" : "outline"} onClick={speech.listening ? speech.stop : speech.start}>
              {speech.listening ? <MicOff /> : <Mic />} {speech.listening ? "Stop listening" : "Speak"}
            </Button>
            <Button type="button" variant="outline" onClick={() => photoRef.current?.click()} disabled={uploading !== null}>
              {uploading === "PHOTO" ? <Loader2 className="animate-spin" /> : <Camera />} Photos
            </Button>
            <Button type="button" variant="outline" onClick={() => planRef.current?.click()} disabled={uploading !== null}>
              {uploading === "PLAN" ? <Loader2 className="animate-spin" /> : <FileText />} Plans
            </Button>
            <Button type="button" variant="outline" onClick={() => scopeRef.current?.click()} disabled={uploading !== null}>
              {uploading === "SCOPE" ? <Loader2 className="animate-spin" /> : <ScrollText />} Scope Document
            </Button>
            <Button type="button" variant="outline" className="col-span-2 sm:col-span-1" onClick={() => setTemplateOpen(true)}>
              <LayoutTemplate /> Template
            </Button>
          </div>
          <input ref={photoRef} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => upload("PHOTO", e.target.files)} />
          <input ref={planRef} type="file" accept="application/pdf,image/png,image/jpeg" multiple hidden onChange={(e) => upload("PLAN", e.target.files)} />
          <input ref={scopeRef} type="file" accept="application/pdf,text/plain,image/png,image/jpeg" hidden onChange={(e) => upload("SCOPE", e.target.files)} />
          {speech.error && <p className="mt-2 text-sm text-destructive">{speech.error}</p>}
          {speech.listening && <p className="mt-2 flex items-center gap-2 text-sm text-navy"><span className="size-2 animate-pulse rounded-full bg-red-500" /> Listening… describe the job.</p>}
          {!description && (
            <button type="button" onClick={() => setDescription(EXAMPLE)} className="mt-3 text-sm text-muted-foreground underline-offset-4 hover:underline">
              Try an example →
            </button>
          )}

          {files.length > 0 && (
            <div className="mt-4 space-y-3 rounded-xl border bg-steel/40 p-3">
              <div className="flex flex-wrap gap-2">
                {files.map((f) => (
                  <span key={f.id} className="inline-flex items-center gap-1.5 rounded-full border bg-white px-2.5 py-1 text-xs">
                    {f.purpose === "PHOTO" ? <Camera className="size-3" /> : <FileText className="size-3" />} {f.name}
                  </span>
                ))}
              </div>
              {analysis && analysis.status === "COMPLETE" && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    <Sparkles className="size-3.5 text-brand" /> Possible observations — confirm before using
                  </div>
                  <ul className="space-y-1.5">
                    {analysis.result.observations.map((o, i) => (
                      <li key={i} className="flex items-start justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm">
                        <span>
                          {o.observation} <span className="text-xs text-muted-foreground">({tradeLabel(o.trade)}, {o.confidence} confidence)</span>
                        </span>
                        <Button size="xs" variant="outline" onClick={() => setDescription((cur) => `${cur}${cur ? " " : ""}${o.observation}.`)}>
                          <Plus /> Add
                        </Button>
                      </li>
                    ))}
                  </ul>
                  {analysis.result.caveats.map((c, i) => (
                    <p key={i} className="mt-1 text-xs text-muted-foreground">⚠ {c}</p>
                  ))}
                </div>
              )}
              {analysis && analysis.status !== "COMPLETE" && <p className="text-sm text-muted-foreground">{analysis.reason}</p>}
            </div>
          )}

          <Button size="lg" variant="brand" className="mt-5 w-full text-base" disabled={interpreting || description.trim().length < 8 || limitReached} onClick={() => runInterpret()}>
            {interpreting ? <Loader2 className="animate-spin" /> : <Wand2 />} BUILD MY ESTIMATE
          </Button>
          <p className="mt-2 text-center text-xs text-muted-foreground">
            {ai.configured && ai.entitled ? "AI interprets your words into catalog scopes. It never sets prices." : "Industry's keyword interpreter maps your words to catalog scopes. Prices always come from your cost data."}
          </p>
        </div>
        <TemplateDialog open={templateOpen} onOpenChange={setTemplateOpen} templates={templates} onPick={(id) => applyTemplate(id)} busy={interpreting} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => setStep("describe")}>
          <ArrowLeft /> Edit description
        </Button>
        {interpretation && (
          <span className="rounded-full bg-steel px-2.5 py-1 text-xs font-medium text-muted-foreground">
            {interpretation.provider === "anthropic" ? "AI scope interpretation" : "Keyword scope interpretation"} · no prices from AI
          </span>
        )}
      </div>
      <div>
        <h1 className="font-display text-3xl font-extrabold text-navy sm:text-4xl">Here&apos;s what we found.</h1>
        {description && <p className="mt-2 line-clamp-3 max-w-3xl text-muted-foreground">“{description}”</p>}
      </div>

      {interpretation?.notes.map((n) => (
        <p key={n} className="rounded-lg bg-steel/70 px-3 py-2 text-sm text-muted-foreground">{n}</p>
      ))}

      {missing.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-center gap-2 font-semibold text-amber-900">
            <Ruler className="size-4" /> Measurements Needed
          </div>
          <ul className="mt-2 grid gap-1 text-sm text-amber-900 sm:grid-cols-2">
            {missing.map(({ item, input }) => (
              <li key={`${item.uid}-${input.key}`}>
                <a href={`#in-${item.uid}-${input.key}`} className="underline-offset-2 hover:underline">
                  {input.note?.startsWith("We need") ? input.note : `${item.name}: ${input.label} (${input.unit})`}
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-amber-800">You can build now — these lines will show MEASUREMENT REQUIRED until you enter them. Industry never guesses.</p>
        </div>
      )}

      {items.length === 0 && (
        <div className="rounded-2xl border border-dashed bg-white p-8 text-center">
          <Hammer className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-2 font-medium">No catalog scopes matched that description.</p>
          <p className="text-sm text-muted-foreground">Add scopes from the catalog or try a template.</p>
        </div>
      )}

      <div className="space-y-5">
        {grouped.map(([trade, list]) => (
          <section key={trade} className="rounded-2xl border bg-white">
            <header className="flex items-center justify-between border-b px-4 py-3 sm:px-5">
              <h2 className="font-display text-sm font-extrabold tracking-[0.15em] text-navy uppercase">{tradeLabel(trade)}</h2>
              <span className="text-xs text-muted-foreground">{list.filter((i) => i.selected).length} of {list.length} selected</span>
            </header>
            <ul className="divide-y">
              {list.map((i) => (
                <li key={i.uid} className={cn("px-4 py-4 sm:px-5", !i.selected && "bg-muted/30")}>
                  <div className="flex items-start gap-3">
                    <Checkbox
                      checked={i.selected}
                      onCheckedChange={(v) => updateItem(i.uid, (x) => ({ ...x, selected: v === true }))}
                      className="mt-1 size-5"
                      aria-label={`Include ${i.name}`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-navy">{i.selected ? <Check className="mr-1 inline size-4 text-success" /> : null}{i.name}</span>
                        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", i.confidence === "high" ? "bg-emerald-100 text-emerald-800" : i.confidence === "medium" ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-800")}>
                          {i.confidence} confidence
                        </span>
                        <span className="text-xs text-muted-foreground">per {i.estimateUnit}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">{i.reason}</p>
                      {i.selected && (
                        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {i.inputs.map((inp) => {
                            const empty = inp.value === null || Number.isNaN(inp.value);
                            return (
                              <div key={inp.key} id={`in-${i.uid}-${inp.key}`} className="space-y-1">
                                <Label className="flex items-center justify-between gap-2 text-xs">
                                  <span>{inp.label}</span>
                                  {empty && inp.required ? (
                                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">MEASUREMENT REQUIRED</span>
                                  ) : (
                                    <span className="text-[10px] font-medium text-muted-foreground">{SOURCE_LABEL[inp.source] ?? inp.source}</span>
                                  )}
                                </Label>
                                <div className="relative">
                                  <Input
                                    type="number"
                                    inputMode="decimal"
                                    min={0}
                                    step="any"
                                    value={empty ? "" : String(inp.value)}
                                    onChange={(e) => {
                                      const v = e.target.value === "" ? null : Number(e.target.value);
                                      updateItem(i.uid, (x) => ({ ...x, inputs: x.inputs.map((y) => (y.key === inp.key ? { ...y, value: v, source: "ESTIMATOR" } : y)) }));
                                    }}
                                    className={cn("pr-14 tabular", empty && inp.required && "border-amber-400 bg-amber-50/50")}
                                  />
                                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs font-medium text-muted-foreground">{inp.unit}</span>
                                </div>
                                {inp.note && <p className="text-[11px] leading-snug text-muted-foreground">{inp.note}</p>}
                              </div>
                            );
                          })}
                          {i.modifiers.map((m) => (
                            <div key={m.key} className="space-y-1">
                              <Label className="text-xs">{m.label}</Label>
                              <Select value={m.selected} onValueChange={(v) => updateItem(i.uid, (x) => ({ ...x, modifiers: x.modifiers.map((y) => (y.key === m.key ? { ...y, selected: v } : y)) }))}>
                                <SelectTrigger aria-label={m.label} className="w-full">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {m.options.map((o) => (
                                    <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${i.name}`} onClick={() => setItems((cur) => cur.filter((x) => x.uid !== i.uid))}>
                      <Trash2 className="size-4 text-muted-foreground" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <Button variant="outline" className="w-full border-dashed" onClick={() => setPickerOpen(true)}>
          <Plus /> Add another scope from the catalog
        </Button>
      </div>

      <section className="rounded-2xl border bg-white p-4 sm:p-5">
        <h2 className="font-display text-lg font-bold text-navy">Project</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="projectName">Project name</Label>
            <Input id="projectName" value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="e.g. Smith Residence — Fence" disabled={!!initial.project} />
          </div>
          {!initial.project && (
            <>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Client</Label>
                <div className="flex flex-wrap gap-1.5">
                  {(clients.length ? (["existing", "new", "none"] as const) : (["new", "none"] as const)).map((m) => (
                    <button key={m} type="button" onClick={() => setClientMode(m)} className={cn("rounded-full border px-3 py-1.5 text-sm", clientMode === m ? "border-navy bg-navy text-white" : "bg-white")}>
                      {m === "existing" ? "Existing client" : m === "new" ? "New client" : "No client yet"}
                    </button>
                  ))}
                </div>
              </div>
              {clientMode === "existing" && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Select value={clientId} onValueChange={setClientId}>
                    <SelectTrigger aria-label="Client" className="w-full"><SelectValue placeholder="Choose a client" /></SelectTrigger>
                    <SelectContent>
                      {clients.map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.name}{c.address ? ` — ${c.address}` : ""}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {clientMode === "new" && (
                <>
                  <Input placeholder="First name" value={newClient.firstName} onChange={(e) => setNewClient({ ...newClient, firstName: e.target.value })} />
                  <Input placeholder="Last name" value={newClient.lastName} onChange={(e) => setNewClient({ ...newClient, lastName: e.target.value })} />
                  <Input placeholder="Email" type="email" value={newClient.email} onChange={(e) => setNewClient({ ...newClient, email: e.target.value })} />
                  <Input placeholder="Phone" type="tel" value={newClient.phone} onChange={(e) => setNewClient({ ...newClient, phone: e.target.value })} />
                </>
              )}
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Project address</Label>
                <Input placeholder="Street address" value={address.line1} onChange={(e) => setAddress({ ...address, line1: e.target.value })} />
              </div>
              <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                <Input placeholder="City" value={address.city} onChange={(e) => setAddress({ ...address, city: e.target.value })} />
                <Input placeholder="State" value={address.state} onChange={(e) => setAddress({ ...address, state: e.target.value })} />
                <Input placeholder="ZIP" value={address.postalCode} onChange={(e) => setAddress({ ...address, postalCode: e.target.value })} />
              </div>
            </>
          )}
        </div>
      </section>

      <div className="sticky bottom-20 z-10 flex flex-col gap-2 rounded-2xl border bg-white/95 p-3 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between lg:bottom-4">
        <div className="text-sm">
          <strong>{items.filter((i) => i.selected).length}</strong> scope{items.filter((i) => i.selected).length === 1 ? "" : "s"} selected
          {missing.length > 0 && (
            <span className="ml-2 inline-flex items-center gap-1 text-amber-700">
              <AlertTriangle className="size-3.5" /> {missing.length} measurement{missing.length === 1 ? "" : "s"} needed
            </span>
          )}
        </div>
        <Button size="lg" variant="brand" onClick={build} disabled={creating || limitReached}>
          {creating ? <Loader2 className="animate-spin" /> : <Hammer />} BUILD ESTIMATE
        </Button>
      </div>

      <AssemblyPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        onPick={async (a) => {
          const res = await scopeItemForAssemblyAction(a.code);
          if (!res.ok) {
            toast.error(res.error);
            return;
          }
          setItems((cur) => [...cur, ...toItems([res.data!], "ESTIMATOR")]);
          setPickerOpen(false);
          toast.success(`Added ${a.name}`);
        }}
      />
    </div>
  );
}

function TemplateDialog({
  open,
  onOpenChange,
  templates,
  onPick,
  busy,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  templates: Props["templates"];
  onPick: (id: string) => void;
  busy: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Start from a template</DialogTitle>
          <DialogDescription>Templates are sets of catalog assemblies. You&apos;ll confirm measurements next.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 sm:grid-cols-2">
          {templates.map((t) => (
            <button key={t.id} type="button" disabled={busy} onClick={() => onPick(t.id)} className="rounded-xl border bg-white p-3 text-left hover:bg-steel/60">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-navy">{t.name}</span>
                {t.isCompany && <span className="rounded bg-brand/20 px-1.5 text-[10px] font-bold">COMPANY</span>}
              </div>
              <div className="text-xs text-muted-foreground">{tradeLabel(t.tradeKey)}</div>
              {t.description && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{t.description}</p>}
            </button>
          ))}
        </div>
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          <X /> Close
        </Button>
      </DialogContent>
    </Dialog>
  );
}
