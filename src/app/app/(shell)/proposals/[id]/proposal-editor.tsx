"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Check, Copy, Download, Eye, Link2, Loader2, Mail, Plus, RefreshCw, Save, Share2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/app/status-badge";
import { markQuestionAnsweredAction, regenerateProposalLinkAction, sendProposalAction, syncProposalFromEstimateAction, updateProposalAction } from "@/lib/actions/proposals";
import type { ProposalDocument } from "@/lib/data/proposal-document";
import { date, money } from "@/lib/format";

export function ProposalEditor({ doc, estimateId, viewCount, estimateTotal, publicUrl, canEdit }: { doc: ProposalDocument; estimateId: string; viewCount: number; estimateTotal: number; publicUrl: string; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const locked = doc.status === "ACCEPTED" || !canEdit;
  const [f, setF] = useState({
    title: doc.title,
    introMessage: doc.introMessage ?? "",
    allowances: doc.allowances ?? "",
    exclusions: doc.exclusions ?? "",
    terms: doc.terms ?? "",
    validUntil: doc.validUntil ?? "",
    showLinePrices: doc.showLinePrices,
    paymentSchedule: doc.paymentSchedule,
    options: doc.options.map((o) => ({ id: o.id, tier: o.tier as "GOOD" | "BETTER" | "BEST" | "OPTION", name: o.name, description: o.description ?? "", price: o.price, isRecommended: o.isRecommended })),
  });
  const [email, setEmail] = useState(doc.client?.email ?? "");
  const scheduleTotal = f.paymentSchedule.reduce((a, s) => a + (Number(s.percent) || 0), 0);
  const outOfSync = Math.abs(estimateTotal - doc.total) > 0.5;

  const save = () =>
    start(async () => {
      const res = await updateProposalAction(doc.id, {
        ...f,
        introMessage: f.introMessage || null,
        allowances: f.allowances || null,
        exclusions: f.exclusions || null,
        terms: f.terms || null,
        validUntil: f.validUntil || null,
        paymentSchedule: f.paymentSchedule.map((s) => ({ label: s.label, percent: Number(s.percent) })),
        options: f.options.map((o) => ({ ...o, price: Number(o.price), description: o.description || null })),
      });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success("Proposal saved");
        router.refresh();
      }
    });

  const share = () =>
    start(async () => {
      const res = await sendProposalAction(doc.id, email || undefined);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      await navigator.clipboard?.writeText(res.data!.url).catch(() => {});
      toast.success(res.data!.delivered ? `Sent to ${email}. Link copied.` : "Proposal shared — secure link copied to clipboard.");
      router.refresh();
    });

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="ghost" size="sm"><Link href={`/app/estimates/${estimateId}`}><ArrowLeft /> Estimate</Link></Button>
        <span className="text-sm text-muted-foreground">{doc.number}</span>
        <StatusBadge status={doc.status} />
        {viewCount > 0 && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Eye className="size-3.5" /> viewed {viewCount}×</span>}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          {outOfSync && doc.status !== "ACCEPTED" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm">
              <span>The estimate total changed ({money(estimateTotal)}) since this proposal was created ({money(doc.total)}).</span>
              <Button size="sm" variant="outline" disabled={pending || !canEdit} onClick={() => start(async () => { const r = await syncProposalFromEstimateAction(doc.id); if (!r.ok) toast.error(r.error); else { toast.success("Scope & totals updated from estimate"); router.refresh(); } })}>
                <RefreshCw /> Update from estimate
              </Button>
            </div>
          )}
          <section className="space-y-3 rounded-2xl border bg-white p-4 sm:p-5">
            <div className="space-y-1.5"><Label>Title</Label><Input value={f.title} disabled={locked} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Introduction</Label><Textarea rows={3} value={f.introMessage} disabled={locked} onChange={(e) => setF({ ...f, introMessage: e.target.value })} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Valid until</Label><Input type="date" value={f.validUntil} disabled={locked} onChange={(e) => setF({ ...f, validUntil: e.target.value })} /></div>
              <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
                Show line-item prices to customer
                <Switch checked={f.showLinePrices} disabled={locked} onCheckedChange={(v) => setF({ ...f, showLinePrices: v })} />
              </label>
            </div>
          </section>

          <section className="rounded-2xl border bg-white p-4 sm:p-5">
            <h2 className="font-semibold">Scope (from estimate)</h2>
            <p className="text-xs text-muted-foreground">Customer sees scope names and descriptions — never material cost, labor cost, markup, profit or internal notes. Edit line names in the estimate.</p>
            <div className="mt-3 space-y-3">
              {doc.sections.map((s, i) => (
                <div key={i}>
                  <div className="flex justify-between text-sm font-semibold"><span>{s.name}</span><span className="tabular">{money(s.total)}</span></div>
                  <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
                    {s.items.map((it, k) => <li key={k}>• {it.name}</li>)}
                  </ul>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-between border-t pt-3 font-semibold">
              <span>Proposal total{doc.tax > 0 ? ` (incl. tax ${money(doc.tax)})` : ""}</span>
              <span className="tabular">{money(doc.total)}</span>
            </div>
          </section>

          <section className="rounded-2xl border bg-white p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Good / Better / Best options</h2>
              {!locked && f.options.length < 3 && (
                <Button size="sm" variant="outline" onClick={() => setF({ ...f, options: [...f.options, { id: undefined as unknown as string, tier: (["GOOD", "BETTER", "BEST"] as const)[f.options.length], name: "", description: "", price: Math.round(doc.total), isRecommended: false }] })}>
                  <Plus /> Add option
                </Button>
              )}
            </div>
            {f.options.length === 0 && <p className="mt-2 text-sm text-muted-foreground">No options — the customer accepts the proposal total.</p>}
            <div className="mt-3 space-y-2">
              {f.options.map((o, i) => (
                <div key={i} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[110px_1fr_130px_auto]">
                  <Select value={o.tier} disabled={locked} onValueChange={(v) => setF({ ...f, options: f.options.map((x, k) => (k === i ? { ...x, tier: v as typeof o.tier } : x)) })}>
                    <SelectTrigger aria-label="Option tier" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{["GOOD", "BETTER", "BEST", "OPTION"].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                  </Select>
                  <Input placeholder="Option name" value={o.name} disabled={locked} onChange={(e) => setF({ ...f, options: f.options.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)) })} />
                  <Input type="number" min={0} step="0.01" value={o.price} disabled={locked} onChange={(e) => setF({ ...f, options: f.options.map((x, k) => (k === i ? { ...x, price: Number(e.target.value) } : x)) })} />
                  <div className="flex items-center gap-1">
                    <Button size="icon-sm" variant={o.isRecommended ? "brand" : "outline"} disabled={locked} title="Recommended" onClick={() => setF({ ...f, options: f.options.map((x, k) => ({ ...x, isRecommended: k === i })) })}><Check /></Button>
                    <Button size="icon-sm" variant="ghost" disabled={locked} aria-label="Remove option" onClick={() => setF({ ...f, options: f.options.filter((_, k) => k !== i) })}><Trash2 /></Button>
                  </div>
                  <Textarea className="sm:col-span-4" rows={2} placeholder="Describe what's included in this option" value={o.description} disabled={locked} onChange={(e) => setF({ ...f, options: f.options.map((x, k) => (k === i ? { ...x, description: e.target.value } : x)) })} />
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3 rounded-2xl border bg-white p-4 sm:p-5">
            <div className="space-y-1.5"><Label>Allowances</Label><Textarea rows={3} value={f.allowances} disabled={locked} onChange={(e) => setF({ ...f, allowances: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Exclusions</Label><Textarea rows={3} value={f.exclusions} disabled={locked} onChange={(e) => setF({ ...f, exclusions: e.target.value })} /></div>
            <div className="space-y-1.5">
              <Label>Payment schedule {scheduleTotal !== 100 && <span className="text-destructive">(totals {scheduleTotal}% — must be 100%)</span>}</Label>
              {f.paymentSchedule.map((s, i) => (
                <div key={i} className="flex gap-2">
                  <Input value={s.label} disabled={locked} onChange={(e) => setF({ ...f, paymentSchedule: f.paymentSchedule.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)) })} />
                  <Input className="w-24" type="number" min={0} max={100} value={s.percent} disabled={locked} onChange={(e) => setF({ ...f, paymentSchedule: f.paymentSchedule.map((x, k) => (k === i ? { ...x, percent: Number(e.target.value) } : x)) })} />
                  <Button size="icon" variant="ghost" disabled={locked} aria-label="Remove payment" onClick={() => setF({ ...f, paymentSchedule: f.paymentSchedule.filter((_, k) => k !== i) })}><Trash2 /></Button>
                </div>
              ))}
              {!locked && <Button size="sm" variant="outline" onClick={() => setF({ ...f, paymentSchedule: [...f.paymentSchedule, { label: "Payment", percent: 0 }] })}><Plus /> Add payment</Button>}
            </div>
            <div className="space-y-1.5"><Label>Terms & conditions</Label><Textarea rows={8} value={f.terms} disabled={locked} onChange={(e) => setF({ ...f, terms: e.target.value })} /></div>
          </section>
        </div>

        <aside className="space-y-4">
          <div className="sticky top-4 space-y-4">
            <div className="space-y-3 rounded-2xl border bg-white p-4">
              {!locked && <Button className="w-full" variant="outline" onClick={save} disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <Save />} Save changes</Button>}
              <div className="space-y-1.5">
                <Label>Customer email</Label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="customer@example.com" />
              </div>
              <Button className="w-full" variant="brand" size="lg" onClick={share} disabled={pending || !canEdit}>
                {email ? <Mail /> : <Share2 />} {doc.status === "DRAFT" ? "Send proposal" : "Share again"}
              </Button>
              <div className="flex gap-2">
                <Button className="flex-1" variant="outline" onClick={() => { navigator.clipboard?.writeText(publicUrl); toast.success("Secure link copied"); }}><Copy /> Copy link</Button>
                <Button asChild className="flex-1" variant="outline"><a href={`/api/proposals/${doc.id}/pdf`} target="_blank" rel="noreferrer"><Download /> PDF</a></Button>
              </div>
              <Button asChild variant="ghost" className="w-full"><a href={publicUrl} target="_blank" rel="noreferrer"><Eye /> Preview as customer</a></Button>
              {canEdit && (
                <button className="flex w-full items-center justify-center gap-1 text-xs text-muted-foreground hover:text-foreground" onClick={() => { if (confirm("Replace the secure link? The old link will stop working.")) start(async () => { await regenerateProposalLinkAction(doc.id); router.refresh(); }); }}>
                  <Link2 className="size-3" /> Regenerate secure link
                </button>
              )}
            </div>
            {doc.acceptance && (
              <div className={`rounded-2xl border p-4 text-sm ${doc.acceptance.decision === "ACCEPTED" ? "border-emerald-200 bg-emerald-50" : "border-rose-200 bg-rose-50"}`}>
                <div className="font-semibold">{doc.acceptance.decision === "ACCEPTED" ? "Accepted" : "Declined"} by {doc.acceptance.signerName}</div>
                <div className="text-xs">{date(doc.acceptance.createdAt)} · signature “{doc.acceptance.signatureText ?? "—"}”</div>
                {doc.acceptance.optionName && <div className="text-xs">Option: {doc.acceptance.optionName} · {money(doc.acceptance.total ?? 0)}</div>}
              </div>
            )}
            <div className="rounded-2xl border bg-white p-4">
              <h3 className="text-sm font-semibold">Customer questions</h3>
              {doc.questions.length === 0 ? (
                <p className="text-xs text-muted-foreground">None yet.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {doc.questions.map((q) => (
                    <li key={q.id} className="rounded-lg border p-2 text-sm">
                      <div className="text-xs text-muted-foreground">{q.name}{q.email ? ` · ${q.email}` : ""} · {date(q.createdAt)}</div>
                      <p className="mt-1">{q.question}</p>
                      {q.answeredAt ? (
                        <div className="mt-1 text-xs text-success">Answered</div>
                      ) : (
                        canEdit && <Button size="xs" variant="outline" className="mt-1" onClick={() => start(async () => { await markQuestionAnsweredAction(q.id); router.refresh(); })}>Mark answered</Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
