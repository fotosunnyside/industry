"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, FileText, LayoutTemplate, Mic, MicOff, ScrollText, Sparkles, ArrowRight, Check, Ruler } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useSpeech } from "@/hooks/use-speech";
import { interpretWithKeywords } from "@/lib/ai/keyword-interpreter";
import { tradeLabel } from "@/lib/trades";

export const HERO_EXAMPLE =
  "Replace 2,100 sq ft architectural shingle roof. Tear off existing roof, replace approximately six sheets of damaged decking, install synthetic underlayment, architectural shingles, drip edge, permit and dumpster.";

export function HeroEstimator() {
  const router = useRouter();
  const [text, setText] = useState("");
  const speech = useSpeech((t) => setText((cur) => (cur ? `${cur} ${t}` : t)));
  const preview = useMemo(() => (text.trim().length > 12 ? interpretWithKeywords(text) : null), [text]);

  const go = (intent?: string) => {
    const params = new URLSearchParams();
    if (text.trim()) params.set("d", text.trim().slice(0, 1500));
    if (intent) params.set("intent", intent);
    router.push(`/app/new${params.size ? `?${params}` : ""}`);
  };

  return (
    <div className="rounded-2xl border bg-white p-4 shadow-[0_20px_60px_-25px_rgba(20,33,61,0.35)] sm:p-6">
      <label htmlFor="hero-scope" className="font-display text-xl font-bold text-navy sm:text-2xl">
        What are you estimating?
      </label>
      <Textarea
        id="hero-scope"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={`e.g. "${HERO_EXAMPLE}"`}
        className="mt-3 min-h-36 resize-none rounded-xl border-input bg-steel/50 p-4 text-base leading-relaxed"
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={speech.listening ? speech.stop : speech.start} aria-pressed={speech.listening}>
          {speech.listening ? <MicOff /> : <Mic />} {speech.listening ? "Stop" : "Speak"}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => go("photos")}>
          <Camera /> Photos
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => go("plans")}>
          <FileText /> Upload Plans
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => go("scope")}>
          <ScrollText /> Upload Scope
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => router.push("/templates")}>
          <LayoutTemplate /> Start From Template
        </Button>
      </div>
      {speech.error && <p className="mt-2 text-sm text-destructive">{speech.error}</p>}
      {!text && (
        <button type="button" className="mt-3 text-left text-sm text-muted-foreground underline-offset-4 hover:underline" onClick={() => setText(HERO_EXAMPLE)}>
          Try the roofing example →
        </button>
      )}
      {preview && preview.scopes.length > 0 && (
        <div className="mt-4 rounded-xl border border-dashed bg-steel/40 p-3">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            <Sparkles className="size-3.5 text-brand" /> Here&apos;s what we found
          </div>
          <div className="flex flex-wrap gap-1.5">
            {preview.trades.map((t) => (
              <span key={t} className="rounded-full bg-navy px-2.5 py-1 text-xs font-medium text-white">
                {tradeLabel(t)}
              </span>
            ))}
          </div>
          <ul className="mt-2 space-y-1 text-sm">
            {preview.scopes.slice(0, 5).map((s) => {
              const missing = s.inputs.filter((i) => i.value === null).length;
              return (
                <li key={s.assemblyCode} className="flex items-start gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" />
                  <span className="flex-1">{s.reason.replace("Keyword match — ", "")}</span>
                  {missing > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs text-warning">
                      <Ruler className="size-3" /> {missing} measurement{missing > 1 ? "s" : ""}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <Button size="lg" variant="brand" className="mt-4 w-full text-base" onClick={() => go()}>
        Build My Estimate <ArrowRight />
      </Button>
      <p className="mt-2 text-center text-xs text-muted-foreground">Free to start. No credit card. Prices come from your costs — never from AI guesses.</p>
    </div>
  );
}
