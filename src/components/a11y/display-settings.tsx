"use client";

import { useState } from "react";
import { Accessibility } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * Display preferences (text size, contrast, motion, link underlines). These are user
 * conveniences on top of the site's own WCAG 2.1 AA conformance — not a substitute for it.
 * Stored per browser and applied before first paint by DISPLAY_PREFS_SCRIPT.
 */
export interface DisplayPrefs {
  text: "default" | "large" | "xlarge";
  contrast: boolean;
  motion: boolean;
  underline: boolean;
}

const KEY = "ie-display";
const DEFAULTS: DisplayPrefs = { text: "default", contrast: false, motion: false, underline: false };

export const DISPLAY_PREFS_SCRIPT = `try{var p=JSON.parse(localStorage.getItem("${KEY}")||"{}"),d=document.documentElement;if(p.text&&p.text!=="default")d.dataset.text=p.text;if(p.contrast)d.dataset.contrast="high";if(p.motion)d.dataset.motion="reduce";if(p.underline)d.dataset.underline="on";}catch(e){}`;

function apply(p: DisplayPrefs) {
  const d = document.documentElement;
  if (p.text === "default") delete d.dataset.text;
  else d.dataset.text = p.text;
  if (p.contrast) d.dataset.contrast = "high";
  else delete d.dataset.contrast;
  if (p.motion) d.dataset.motion = "reduce";
  else delete d.dataset.motion;
  if (p.underline) d.dataset.underline = "on";
  else delete d.dataset.underline;
}

function read(): DisplayPrefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

export function DisplaySettings({ variant = "button", className }: { variant?: "button" | "link" | "sidebar"; className?: string }) {
  const [prefs, setPrefs] = useState<DisplayPrefs>(DEFAULTS);
  const [open, setOpen] = useState(false);
  const update = (patch: Partial<DisplayPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    apply(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable: applies for this page only */
    }
  };
  const toggle = (k: "contrast" | "motion" | "underline", label: string, hint: string) => (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border p-3">
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      <input type="checkbox" className="mt-1 size-5 shrink-0" checked={prefs[k]} onChange={(e) => update({ [k]: e.target.checked })} />
    </label>
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setPrefs(read());
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        {variant === "link" ? (
          <button type="button" className={cn("inline-flex items-center gap-1.5 hover:text-white", className)}><Accessibility className="size-4" aria-hidden /> Accessibility &amp; display</button>
        ) : variant === "sidebar" ? (
          <button type="button" className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground", className)}>
            <Accessibility className="size-4" aria-hidden /> Display settings
          </button>
        ) : (
          <Button type="button" variant="ghost" size="icon" aria-label="Accessibility and display settings" className={className}><Accessibility className="size-5" /></Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Display settings</DialogTitle>
          <DialogDescription>Saved in this browser. Your browser and device accessibility settings also work everywhere on this site.</DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-semibold">Text size</legend>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Text size">
            {(["default", "large", "xlarge"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={prefs.text === t}
                onClick={() => update({ text: t })}
                className={cn("rounded-lg border py-2 font-medium", prefs.text === t ? "border-navy bg-navy text-white" : "bg-white", t === "large" && "text-lg", t === "xlarge" && "text-xl")}
              >
                {t === "default" ? "Default" : t === "large" ? "Large" : "Larger"}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="space-y-2">
          {toggle("contrast", "High contrast", "Darker text, stronger borders and focus outlines.")}
          {toggle("motion", "Reduce motion", "Turns off animations and transitions.")}
          {toggle("underline", "Underline links", "Makes every link easy to spot.")}
        </div>
        <div className="flex items-center justify-between gap-2 pt-1">
          <a href="/accessibility" className="text-sm underline">Accessibility statement</a>
          <Button type="button" variant="outline" onClick={() => update(DEFAULTS)}>Reset</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
