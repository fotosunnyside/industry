"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { tradeLabel } from "@/lib/trades";

export interface AssemblyOption {
  id: string;
  lineageId: string;
  code: string;
  name: string;
  tradeKey: string;
  estimateUnit: string;
  description: string | null;
  isCompany: boolean;
}

export function AssemblyPickerDialog({
  open,
  onOpenChange,
  onPick,
  title = "Add a scope",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onPick: (a: AssemblyOption) => void | Promise<void>;
  title?: string;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<AssemblyOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/catalog/assemblies?q=${encodeURIComponent(q)}&limit=25&record=${q.length >= 3 ? 1 : 0}`, { signal: ctrl.signal });
        if (res.ok) setResults((await res.json()).results);
      } catch {
        /* aborted */
      } finally {
        setLoading(false);
      }
    }, q ? 220 : 0);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] gap-3 overflow-hidden sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Search the Industry Cost Catalog and your company assemblies.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. vinyl fence, 4 inch slab, recessed light" className="pl-9" />
        </div>
        <div className="-mx-1 max-h-[55dvh] overflow-y-auto px-1">
          {loading && <div className="flex items-center gap-2 p-3 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Searching…</div>}
          {!loading && results.length === 0 && (
            <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              No matching assemblies. Your search was recorded so the Industry team can add it. You can add a custom line item in the estimate meanwhile.
            </div>
          )}
          <ul className="space-y-1.5">
            {results.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={async () => {
                    setBusy(a.id);
                    try {
                      await onPick(a);
                    } finally {
                      setBusy(null);
                    }
                  }}
                  className="flex w-full items-center gap-3 rounded-lg border bg-white px-3 py-2.5 text-left hover:bg-steel/60 disabled:opacity-60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{a.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {tradeLabel(a.tradeKey)} · per {a.estimateUnit} · {a.code}
                      {a.isCompany && <span className="ml-1 rounded bg-brand/20 px-1 font-semibold text-navy">Company</span>}
                    </div>
                  </div>
                  {busy === a.id ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4 text-muted-foreground" />}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
      </DialogContent>
    </Dialog>
  );
}
