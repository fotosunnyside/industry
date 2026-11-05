"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { CheckCircle2, FileUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { analyzeImportAction, commitImportAction, previewImportAction, type AnalyzeResult, type ImportSummary } from "@/lib/actions/admin";
import type { FieldDef, ImportTarget } from "@/lib/imports";
import { cn } from "@/lib/utils";

const TARGET_LABEL: Record<ImportTarget, string> = {
  COST_ITEMS: "Products & materials",
  PRICE_OBSERVATIONS: "Price observations",
  LABOR_RATES: "Labor rates",
  PRODUCTIVITY: "Production rates",
};

const STEPS = ["Upload", "Map columns", "Preview", "Done"];

export function ImportWizard({ sources, fields }: { sources: { id: string; name: string; sourceType: string; isDemo: boolean }[]; fields: Record<ImportTarget, FieldDef[]> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [step, setStep] = useState(0);
  const [target, setTarget] = useState<ImportTarget>("PRICE_OBSERVATIONS");
  const [file, setFile] = useState<AnalyzeResult | null>(null);
  const [mapping, setMapping] = useState<Record<string, number | null>>({});
  const [sourceId, setSourceId] = useState<string>("");
  const [preview, setPreview] = useState<ImportSummary | null>(null);
  const [result, setResult] = useState<ImportSummary | null>(null);
  const defs = fields[target];
  const missingRequired = useMemo(() => defs.filter((f) => f.required && (mapping[f.key] === null || mapping[f.key] === undefined)), [defs, mapping]);
  const needsSource = target === "PRICE_OBSERVATIONS";
  const input = () => ({ target, fileName: file!.fileName, format: file!.format, mapping, rows: file!.rows, sourceId: sourceId || null });

  const reset = () => {
    setStep(0);
    setFile(null);
    setPreview(null);
    setResult(null);
    setMapping({});
  };

  return (
    <section className="rounded-2xl border bg-white p-4 sm:p-5">
      <ol className="mb-5 flex flex-wrap gap-2 text-sm" aria-label="Import steps">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined} className={cn("flex items-center gap-2 rounded-full border px-3 py-1", i === step ? "border-navy bg-navy text-white" : i < step ? "bg-steel text-navy" : "text-muted-foreground")}>
            <span className="font-semibold tabular">{i + 1}</span> {s}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            fd.set("target", target);
            start(async () => {
              const res = await analyzeImportAction(fd);
              if (!res.ok) return void toast.error(res.error);
              setFile(res.data!);
              setMapping(res.data!.suggested);
              setStep(1);
            });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="target">What are you importing?</Label>
            <select id="target" value={target} onChange={(e) => setTarget(e.target.value as ImportTarget)} className="h-10 w-full rounded-lg border bg-white px-3 text-sm">
              {(Object.keys(TARGET_LABEL) as ImportTarget[]).map((t) => <option key={t} value={t}>{TARGET_LABEL[t]}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="file">File (.csv, .json, .xlsx — up to 5,000 rows)</Label>
            <Input id="file" name="file" type="file" accept=".csv,.json,.xlsx,text/csv,application/json" required />
          </div>
          <div className="text-xs text-muted-foreground sm:col-span-2">
            Expected columns: {defs.map((f) => `${f.label}${f.required ? "*" : ""}`).join(", ")}. Column names are matched automatically; you confirm the mapping next.
          </div>
          <div><Button type="submit" variant="brand" disabled={pending}>{pending ? <Loader2 className="size-4 animate-spin" /> : <FileUp className="size-4" />} Read file</Button></div>
        </form>
      )}

      {step === 1 && file && (
        <div className="space-y-4">
          <p className="text-sm">
            <strong>{file.fileName}</strong> · {file.format} · {file.rows.length} rows · {file.headers.length} columns
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {defs.map((f) => (
              <div key={f.key} className="space-y-1.5">
                <Label htmlFor={`map-${f.key}`}>{f.label}{f.required && <span className="text-red-700"> *</span>}</Label>
                <select
                  id={`map-${f.key}`}
                  value={mapping[f.key] ?? ""}
                  onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value === "" ? null : Number(e.target.value) })}
                  className={cn("h-10 w-full rounded-lg border bg-white px-3 text-sm", f.required && (mapping[f.key] ?? null) === null && "border-red-400")}
                >
                  <option value="">— not in file —</option>
                  {file.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                </select>
              </div>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sourceId">Source (provenance){needsSource && <span className="text-red-700"> *</span>}</Label>
            <select id="sourceId" value={sourceId} onChange={(e) => setSourceId(e.target.value)} className="h-10 w-full max-w-lg rounded-lg border bg-white px-3 text-sm">
              <option value="">{needsSource ? "Choose a source…" : "No source"}</option>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.sourceType.toLowerCase().replace(/_/g, " ")}){s.isDemo ? " — DEMO" : ""}</option>)}
            </select>
            <p className="text-xs text-muted-foreground">Missing a source? <Link href="/admin/sources" className="underline">Add it first</Link>.</p>
          </div>
          <div tabIndex={0} className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[600px] text-xs">
              <thead className="bg-steel/60 text-left"><tr>{file.headers.map((h, i) => <th key={i} className="px-2 py-1.5 font-semibold">{h}</th>)}</tr></thead>
              <tbody className="divide-y">{file.rows.slice(0, 5).map((r, i) => <tr key={i}>{file.headers.map((_, j) => <td key={j} className="max-w-48 truncate px-2 py-1.5">{r[j]}</td>)}</tr>)}</tbody>
            </table>
          </div>
          {missingRequired.length > 0 && <p className="text-sm text-red-700">Map the required fields: {missingRequired.map((f) => f.label).join(", ")}.</p>}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={reset}>Start over</Button>
            <Button
              variant="brand"
              disabled={pending || missingRequired.length > 0 || (needsSource && !sourceId)}
              onClick={() =>
                start(async () => {
                  const res = await previewImportAction(input());
                  if (!res.ok) return void toast.error(res.error);
                  setPreview(res.data!);
                  setStep(2);
                })
              }
            >
              {pending && <Loader2 className="size-4 animate-spin" />} Validate & preview
            </Button>
          </div>
        </div>
      )}

      {step === 2 && preview && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3 sm:max-w-xl">
            <Stat label="Will import" value={preview.valid} tone="good" />
            <Stat label="To Review Queue" value={preview.review} tone="warn" />
            <Stat label="Skipped (errors)" value={preview.errors} tone="bad" />
          </div>
          <div className="max-h-[420px] overflow-auto rounded-xl border">
            <table className="w-full min-w-[720px] text-xs">
              <thead className="sticky top-0 bg-steel text-left"><tr><th className="px-2 py-1.5">Row</th><th className="px-2 py-1.5">Status</th>{defs.map((f) => <th key={f.key} className="px-2 py-1.5">{f.label}</th>)}{target === "PRICE_OBSERVATIONS" && <th className="px-2 py-1.5">Matched item</th>}<th className="px-2 py-1.5">Issues</th></tr></thead>
              <tbody className="divide-y">
                {preview.rows.slice(0, 300).map((r) => (
                  <tr key={r.index} className={r.status === "ERROR" ? "bg-red-50" : r.status === "REVIEW" ? "bg-amber-50" : ""}>
                    <td className="px-2 py-1.5 tabular">{r.index + 2}</td>
                    <td className="px-2 py-1.5 font-semibold">{r.status}</td>
                    {defs.map((f) => <td key={f.key} className="max-w-40 truncate px-2 py-1.5">{r.values[f.key] === null || r.values[f.key] === undefined ? "" : String(r.values[f.key])}</td>)}
                    {target === "PRICE_OBSERVATIONS" && <td className="max-w-48 truncate px-2 py-1.5">{r.match ? `${r.match.name}${r.match.exact ? "" : ` (${Math.round(r.match.score * 100)}%)`}` : "—"}</td>}
                    <td className="px-2 py-1.5 text-muted-foreground">{r.issues.join(" ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep(1)}>Back to mapping</Button>
            <Button
              variant="brand"
              disabled={pending || preview.valid + preview.review === 0}
              onClick={() =>
                start(async () => {
                  const res = await commitImportAction(input());
                  if (!res.ok) return void toast.error(res.error);
                  setResult(res.data!);
                  setStep(3);
                  router.refresh();
                })
              }
            >
              {pending && <Loader2 className="size-4 animate-spin" />} Import {preview.valid} rows{preview.review ? ` + queue ${preview.review} for review` : ""}
            </Button>
          </div>
        </div>
      )}

      {step === 3 && result && (
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-lg font-semibold text-navy"><CheckCircle2 className="size-5 text-success" /> Import complete</p>
          <p className="text-sm">{result.imported} rows imported · {result.review} sent to the <Link href="/admin/review" className="underline">Review Queue</Link> · {result.errors} skipped.</p>
          <Button variant="outline" onClick={reset}>Import another file</Button>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: "good" | "warn" | "bad" }) {
  return (
    <div className={cn("rounded-xl border p-3", tone === "good" && "border-success/40 bg-success/5", tone === "warn" && "border-amber-300 bg-amber-50", tone === "bad" && "border-red-200 bg-red-50")}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-display text-2xl font-bold text-navy tabular">{value}</div>
    </div>
  );
}
