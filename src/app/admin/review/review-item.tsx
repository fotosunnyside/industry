"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resolveReviewItemAction } from "@/lib/actions/admin";

export function ReviewItem({ id, target, suggested, roles }: { id: string; target: string | null; suggested: { id: string; name: string; score: number | null } | null; roles: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [match, setMatch] = useState<{ id: string; name: string } | null>(suggested);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ id: string; name: string; itemCode: string }[]>([]);
  const [notes, setNotes] = useState("");
  const needsItem = target === "PRICE_OBSERVATIONS";
  const needsRole = target === "LABOR_RATES";
  const go = (decision: "APPROVE" | "REJECT" | "MERGE") =>
    start(async () => {
      const res = await resolveReviewItemAction(id, decision, { matchId: match?.id ?? null, notes: notes || undefined });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(decision === "REJECT" ? "Rejected" : decision === "MERGE" ? "Merged" : "Approved");
        router.refresh();
      }
    });
  const search = async () => {
    const r = await fetch(`/api/catalog/items?q=${encodeURIComponent(q)}&limit=8&record=0`);
    if (r.ok) setResults((await r.json()).results);
  };
  return (
    <div className="mt-3 space-y-2 border-t pt-3">
      {needsItem && (
        <div className="space-y-2 text-sm">
          <div>Catalog item: {match ? <strong>{match.name}</strong> : <span className="text-amber-700">none selected</span>}{suggested && match?.id === suggested.id && suggested.score !== null ? <span className="text-muted-foreground"> (suggested, {Math.round(suggested.score * 100)}% similar)</span> : null}</div>
          <div className="flex max-w-lg gap-2">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a different item" aria-label="Find catalog item" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }} />
            <Button type="button" variant="outline" onClick={search}><Search className="size-4" /></Button>
          </div>
          {results.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {results.map((r) => <button key={r.id} type="button" onClick={() => { setMatch(r); setResults([]); }} className="rounded-full border px-2.5 py-0.5 text-xs hover:bg-steel">{r.name} · {r.itemCode}</button>)}
            </div>
          )}
        </div>
      )}
      {needsRole && (
        <select aria-label="Labor role" value={match?.id ?? ""} onChange={(e) => setMatch(roles.find((r) => r.id === e.target.value) ?? null)} className="h-9 rounded-lg border bg-white px-2 text-sm">
          <option value="">Choose labor role…</option>
          {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)" aria-label="Resolution notes" className="max-w-xs" />
        <Button size="sm" variant="brand" disabled={pending || ((needsItem || needsRole) && !match)} onClick={() => go("APPROVE")}>{pending && <Loader2 className="size-3.5 animate-spin" />} Approve</Button>
        {needsItem && <Button size="sm" variant="outline" disabled={pending || !match} onClick={() => go("MERGE")}>Merge as alias + approve</Button>}
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => go("REJECT")}>Reject</Button>
      </div>
    </div>
  );
}
