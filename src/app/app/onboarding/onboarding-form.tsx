"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { completeOnboardingAction } from "@/lib/actions/company";
import { WORK_TYPES } from "@/lib/trades";
import { cn } from "@/lib/utils";

interface Props {
  defaults: { fullName: string; companyName: string; plan?: string; next?: string };
}

export function OnboardingForm({ defaults }: Props) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [pending, start] = useTransition();
  const [work, setWork] = useState<string[]>([]);
  const [method, setMethod] = useState<"MARKUP" | "MARGIN">("MARKUP");
  const [units, setUnits] = useState<"imperial" | "metric">("imperial");
  const [logoName, setLogoName] = useState<string | null>(null);

  const submit = (form: FormData) => {
    if (step === 0) {
      const required = ["companyName", "fullName", "postalCode"];
      if (required.some((k) => !String(form.get(k) ?? "").trim())) {
        toast.error("Fill in company name, your name and ZIP code.");
        return;
      }
      setStep(1);
      return;
    }
    if (work.length === 0) {
      toast.error("Choose at least one type of work.");
      return;
    }
    for (const w of work) form.append("workTypes", w);
    form.set("pricingMethod", method);
    form.set("unitSystem", units);
    if (defaults.plan) form.set("plan", defaults.plan);
    start(async () => {
      const res = await completeOnboardingAction(form);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("You're all set. Let's price your first job.");
      router.push(defaults.next && defaults.next.startsWith("/app") && !defaults.next.startsWith("/app/onboarding") ? defaults.next : "/app/new");
      router.refresh();
    });
  };

  return (
    // onSubmit rather than a form action: React resets fields after every action,
    // which would clear step 1's answers when moving to step 2.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
      className="space-y-6"
    >
      <ol className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {["Your company", "Your work"].map((s, i) => (
          <li key={s} className="flex items-center gap-2">
            <span className={cn("flex size-6 items-center justify-center rounded-full", i <= step ? "bg-brand text-brand-foreground" : "bg-muted")}>{i < step ? <Check className="size-3.5" /> : i + 1}</span>
            <span className={i === step ? "text-foreground" : ""}>{s}</span>
            {i === 0 && <span className="mx-1 h-px w-8 bg-border" />}
          </li>
        ))}
      </ol>

      <div className={cn("space-y-5", step !== 0 && "hidden")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Company name" name="companyName" defaultValue={defaults.companyName} required />
          <Field label="Your name" name="fullName" defaultValue={defaults.fullName} required />
          <Field label="ZIP / postal code" name="postalCode" inputMode="text" required placeholder="33602" />
          <Field label="Service radius (miles)" name="serviceRadius" type="number" min={0} max={1000} defaultValue="30" />
        </div>
        <div className="space-y-1.5">
          <Label>Company logo (optional)</Label>
          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed bg-white px-4 py-3 text-sm hover:bg-muted/50">
            <Upload className="size-4 text-muted-foreground" />
            <span className="flex-1 truncate">{logoName ?? "PNG, JPG, WEBP or SVG up to 2 MB"}</span>
            <input type="file" name="logo" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => setLogoName(e.target.files?.[0]?.name ?? null)} />
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Default overhead %" name="overheadPercent" type="number" step="0.1" min={0} max={300} defaultValue="10" />
          <div className="space-y-1.5">
            <Label htmlFor="profitPercent">Default profit %</Label>
            <Input id="profitPercent" name="profitPercent" type="number" step="0.1" min={0} max={99} defaultValue="15" />
            <div className="flex gap-1">
              {(["MARKUP", "MARGIN"] as const).map((m) => (
                <button type="button" key={m} onClick={() => setMethod(m)} className={cn("flex-1 rounded-md border px-2 py-1 text-xs font-medium", method === m ? "border-navy bg-navy text-white" : "bg-white")}>
                  {m === "MARKUP" ? "as markup" : "as gross margin"}
                </button>
              ))}
            </div>
          </div>
          <Field label="Default tax %" name="taxPercent" type="number" step="0.01" min={0} max={50} defaultValue="0" />
        </div>
        <div className="space-y-1.5">
          <Label>Primary units</Label>
          <div className="grid grid-cols-2 gap-2">
            {(["imperial", "metric"] as const).map((u) => (
              <button type="button" key={u} aria-pressed={units === u} onClick={() => setUnits(u)} className={cn("rounded-xl border px-4 py-3 text-left text-sm", units === u ? "border-navy ring-2 ring-brand" : "bg-white")}>
                <div className="font-semibold capitalize">{u}</div>
                <div className="text-xs text-muted-foreground">{u === "imperial" ? "SF, LF, CY, gallons" : "m², m, m³, liters"}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={cn("space-y-4", step !== 1 && "hidden")}>
        <div>
          <h2 className="text-xl font-bold text-navy">What type of work do you estimate?</h2>
          <p className="text-sm text-muted-foreground">Choose all that apply. We&apos;ll prioritize these trades in search results and templates.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {WORK_TYPES.map((w) => {
            const on = work.includes(w.key);
            return (
              <button
                type="button"
                key={w.key}
                aria-pressed={on}
                onClick={() => setWork((cur) => (on ? cur.filter((x) => x !== w.key) : [...cur, w.key]))}
                className={cn("flex items-center justify-between gap-2 rounded-xl border px-3 py-3 text-left text-sm font-medium transition-colors", on ? "border-navy bg-navy text-white" : "bg-white hover:bg-muted")}
              >
                {w.label}
                {on && <Check className="size-4 text-brand" />}
              </button>
            );
          })}
        </div>
        <label htmlFor="dataContribution" className="flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-4">
          <input id="dataContribution" name="dataContribution" type="checkbox" className="mt-1 size-4 shrink-0" />
          <span className="space-y-1 text-sm">
            <span className="block font-semibold text-navy">Help build better local prices (optional)</span>
            <span className="block text-muted-foreground">
              Share anonymized unit prices from the invoices you confirm. They&apos;re combined with other contractors&apos; prices only when at least 3 companies bought the
              same item, and your company name, clients, addresses and estimates are never shared. You can turn this off anytime in Settings → Data &amp; Privacy.
            </span>
          </span>
        </label>
      </div>

      <div className="flex gap-2">
        {step === 1 && (
          <Button type="button" variant="outline" size="lg" onClick={() => setStep(0)}>
            <ArrowLeft /> Back
          </Button>
        )}
        <Button type="submit" variant="brand" size="lg" className="flex-1" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {step === 0 ? (
            <>
              Continue <ArrowRight />
            </>
          ) : (
            "Finish setup"
          )}
        </Button>
      </div>
    </form>
  );
}

function Field({ label, name, ...props }: { label: string; name: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} {...props} />
    </div>
  );
}
