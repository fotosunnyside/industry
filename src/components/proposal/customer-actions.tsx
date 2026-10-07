"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Download, Loader2, MessageCircleQuestion, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { askProposalQuestionAction, decideProposalAction } from "@/lib/actions/proposals";
import { date, money } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Props {
  token: string;
  status: string;
  expired: boolean;
  total: number;
  options: { id: string; tier: string; name: string; description: string | null; price: number; isRecommended: boolean }[];
  selectedOptionId: string | null;
  acceptance: { decision: string; signerName: string; optionName: string | null; total: number | null; createdAt: Date } | null;
}

export function CustomerOptions({ options, selected, onSelect, locked }: { options: Props["options"]; selected: string | null; onSelect: (id: string) => void; locked: boolean }) {
  if (!options.length) return null;
  return (
    <section>
      <h2 className="mb-3 text-xs font-bold tracking-[0.2em] text-navy uppercase">Choose your option</h2>
      <div className="grid gap-3 md:grid-cols-3" role="radiogroup" aria-label="Proposal options">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={selected === o.id}
            disabled={locked}
            onClick={() => onSelect(o.id)}
            className={cn("relative flex flex-col rounded-2xl border-2 bg-white p-4 text-left transition-all", selected === o.id ? "border-navy shadow-lg ring-4 ring-brand/40" : "border-border hover:border-navy/40")}
          >
            {o.isRecommended && <span className="absolute -top-2.5 left-4 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-brand-foreground">RECOMMENDED</span>}
            <span className="text-[11px] font-bold tracking-widest text-muted-foreground">{o.tier}</span>
            <span className="font-semibold text-navy">{o.name}</span>
            {o.description && <span className="mt-1 flex-1 text-sm text-muted-foreground">{o.description}</span>}
            <span className="mt-3 font-display text-2xl font-extrabold text-navy tabular">{money(o.price)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function CustomerActions({ token, status, expired, total, options, selectedOptionId, acceptance }: Props) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(selectedOptionId ?? options.find((o) => o.isRecommended)?.id ?? null);
  const [mode, setMode] = useState<"none" | "accept" | "decline" | "question">("none");
  const [form, setForm] = useState({ name: "", email: "", signature: "", agree: false, reason: "", question: "" });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const decided = status === "ACCEPTED" || status === "DECLINED";
  const chosen = options.find((o) => o.id === selected);

  const submit = (decision: "ACCEPTED" | "DECLINED") =>
    start(async () => {
      setError(null);
      const res = await decideProposalAction(token, {
        decision,
        signerName: form.name,
        signerEmail: form.email,
        signature: form.signature,
        optionId: selected,
        declineReason: form.reason,
        agree: form.agree,
      });
      if (!res.ok) setError(res.error);
      else router.refresh();
    });

  return (
    <div className="space-y-5">
      <CustomerOptions options={options} selected={selected} onSelect={setSelected} locked={decided} />
      {options.length > 0 && (
        <div className="flex items-center justify-between rounded-2xl bg-navy p-5 text-white">
          <div className="text-xs font-semibold tracking-[0.2em] text-white/70 uppercase">{chosen ? `Total — ${chosen.name}` : "Select an option"}</div>
          <div className="font-display text-3xl font-extrabold tabular">{chosen ? money(chosen.price) : "—"}</div>
        </div>
      )}

      {decided && acceptance ? (
        <div className={cn("flex items-start gap-3 rounded-2xl p-5", acceptance.decision === "ACCEPTED" ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-900")}>
          {acceptance.decision === "ACCEPTED" ? <CheckCircle2 className="size-6 shrink-0" /> : <XCircle className="size-6 shrink-0" />}
          <div>
            <div className="font-semibold">
              {acceptance.decision === "ACCEPTED" ? "Accepted" : "Declined"} by {acceptance.signerName} on {date(acceptance.createdAt)}
            </div>
            {acceptance.optionName && <div className="text-sm">Option: {acceptance.optionName} · {money(acceptance.total ?? total)}</div>}
            {acceptance.decision === "ACCEPTED" && <div className="text-sm">Thank you! The contractor has been notified and will be in touch to schedule.</div>}
          </div>
        </div>
      ) : expired ? (
        <div className="rounded-2xl bg-amber-50 p-5 text-amber-900">This proposal has expired. Please contact the contractor for an updated proposal.</div>
      ) : (
        <>
          {mode === "none" && (
            <div className="grid gap-2 sm:grid-cols-3">
              <Button size="lg" variant="brand" onClick={() => setMode("accept")} disabled={options.length > 0 && !selected}>
                <CheckCircle2 /> Accept
              </Button>
              <Button size="lg" variant="outline" onClick={() => setMode("question")}>
                <MessageCircleQuestion /> Ask a Question
              </Button>
              <Button size="lg" variant="ghost" onClick={() => setMode("decline")}>
                <XCircle /> Decline
              </Button>
            </div>
          )}
          {(mode === "accept" || mode === "decline" || mode === "question") && (
            <form
              className="space-y-3 rounded-2xl border bg-white p-5"
              onSubmit={(e) => {
                e.preventDefault();
                if (mode === "question") {
                  start(async () => {
                    setError(null);
                    const res = await askProposalQuestionAction(token, { name: form.name, email: form.email, question: form.question });
                    if (!res.ok) setError(res.error);
                    else {
                      setDone("Your question was sent. The contractor will get back to you.");
                      setMode("none");
                    }
                  });
                } else submit(mode === "accept" ? "ACCEPTED" : "DECLINED");
              }}
            >
              <h3 className="font-display text-lg font-bold text-navy">{mode === "accept" ? "Accept this proposal" : mode === "decline" ? "Decline this proposal" : "Ask a question"}</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5"><Label htmlFor="c-name">Full name</Label><Input id="c-name" required autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
                <div className="space-y-1.5"><Label htmlFor="c-email">Email {mode !== "question" && "(optional)"}</Label><Input id="c-email" type="email" autoComplete="email" required={mode === "question"} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              </div>
              {mode === "accept" && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="c-sig">Type your full name as your signature</Label>
                    <Input id="c-sig" required value={form.signature} onChange={(e) => setForm({ ...form, signature: e.target.value })} className="font-serif text-xl italic" placeholder={form.name || "Your name"} />
                  </div>
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-1 size-4" checked={form.agree} onChange={(e) => setForm({ ...form, agree: e.target.checked })} />
                    I agree to this proposal{chosen ? ` (${chosen.name}, ${money(chosen.price)})` : ""}, its terms and payment schedule, and that my typed name is my electronic signature.
                  </label>
                </>
              )}
              {mode === "decline" && (
                <div className="space-y-1.5"><Label htmlFor="c-reason">Reason (optional)</Label><Textarea id="c-reason" rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></div>
              )}
              {mode === "question" && (
                <div className="space-y-1.5"><Label htmlFor="c-q">Your question</Label><Textarea id="c-q" rows={4} required value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} /></div>
              )}
              {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setMode("none")}>Cancel</Button>
                <Button type="submit" variant={mode === "decline" ? "destructive" : "brand"} className="flex-1" disabled={pending}>
                  {pending && <Loader2 className="animate-spin" />} {mode === "accept" ? "Sign & accept" : mode === "decline" ? "Decline proposal" : "Send question"}
                </Button>
              </div>
            </form>
          )}
          {done && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{done}</p>}
        </>
      )}
      <Button asChild variant="outline" className="w-full">
        <a href={`/proposal/${token}/pdf`} target="_blank" rel="noreferrer"><Download /> Download PDF</a>
      </Button>
    </div>
  );
}
