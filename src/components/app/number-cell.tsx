"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Spreadsheet-like numeric cell: edits locally, commits on blur or Enter.
 * Empty commits `null` (clears an override / marks a measurement as needed).
 */
export function NumberCell({
  value,
  onCommit,
  placeholder,
  disabled,
  className,
  suffix,
  highlight,
  ariaLabel,
  step = "any",
}: {
  value: number | null | undefined;
  onCommit: (v: number | null) => void | Promise<void>;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  suffix?: string;
  highlight?: "override" | "required" | null;
  ariaLabel: string;
  step?: string;
}) {
  const [text, setText] = useState(value === null || value === undefined ? "" : String(round(value)));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- keep cell in sync with server value when not editing
    if (!focused) setText(value === null || value === undefined ? "" : String(round(value)));
  }, [value, focused]);
  const commit = () => {
    const v = text.trim() === "" ? null : Number(text);
    if (v !== null && (!Number.isFinite(v) || v < 0)) {
      setText(value === null || value === undefined ? "" : String(round(value)));
      return;
    }
    const current = value === null || value === undefined ? null : round(value);
    if (v === current) return;
    void onCommit(v);
  };
  return (
    <div className={cn("relative", className)}>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        min={0}
        aria-label={ariaLabel}
        disabled={disabled}
        value={text}
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setText(value === null || value === undefined ? "" : String(round(value)));
            setFocused(false);
          }
        }}
        className={cn(
          "h-8 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 text-right text-sm tabular outline-none transition-colors hover:border-input focus:border-ring focus:bg-white focus:ring-2 focus:ring-ring/40 disabled:opacity-70",
          highlight === "override" && "bg-brand/15 font-semibold",
          highlight === "required" && "border-amber-400 bg-amber-50",
          suffix && "pr-9",
        )}
      />
      {suffix && <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[10px] font-medium text-muted-foreground">{suffix}</span>}
    </div>
  );
}

function round(v: number): number {
  return Math.round(v * 10000) / 10000;
}
