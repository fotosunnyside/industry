import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { Tx } from "@/lib/db";
import { AI_MODEL, isAiEnabled } from "@/lib/config";
import type { InputVariableDef, ModifierSnapshot } from "@/lib/engine";
import { tradeLabel } from "@/lib/trades";
import { interpretWithKeywords } from "./keyword-interpreter";
import { normalizeText } from "./measurements";
import {
  AiScopeOutputSchema,
  ScopeInterpretationSchema,
  type AiScopeOutput,
  type ScopeCandidate,
  type ScopeInputGuess,
  type ScopeInterpretation,
} from "./schema";

interface CandidateAssembly {
  id: string;
  code: string;
  name: string;
  tradeKey: string;
  estimateUnit: string;
  description: string | null;
  inputs: InputVariableDef[];
}

/** Retrieves a bounded set of catalog assemblies relevant to the description (scales to large catalogs). */
async function candidateAssemblies(tx: Tx, companyId: string, description: string, extraCodes: string[]): Promise<CandidateAssembly[]> {
  const words = normalizeText(description)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !/^\d+$/.test(w))
    .slice(0, 40);
  const tsq = words.join(" | ");
  return tx<CandidateAssembly[]>`
    select distinct on (code) id, code, name, trade_key, estimate_unit, description, inputs
    from assemblies
    where ((company_id = ${companyId} and status <> 'DEPRECATED') or (company_id is null and status = 'PUBLISHED'))
      and (code = any(${extraCodes}) or (${tsq} <> '' and search_text @@ to_tsquery('english', ${tsq || "x"})))
    order by code, (company_id is not null) desc, version desc
    limit 150`;
}

const SYSTEM = `You are the scope-interpretation step of Industry Estimating, a construction estimating platform.
You classify the contractor's project description into catalog assemblies. You NEVER price anything and NEVER invent quantities.
Rules:
- Choose assemblyCode values ONLY from the provided catalog list.
- For each input, set value only when the number is explicitly stated in the description (or is simple arithmetic on stated dimensions, e.g. 8x10 room = 80 SF). Put the exact supporting words from the description in "evidence".
- If a measurement is not stated, set value to null and add a short question asking the contractor for it (e.g. "We need the approximate shower wall area.").
- Use possibleMissing for scope that is commonly related but NOT described (permit, dumpster, waterproofing...). Do not put those in scopes.
- Keep reasons short and quote the description.`;

function validateAiOutput(ai: AiScopeOutput, candidates: CandidateAssembly[], description: string): ScopeInterpretation {
  const byCode = new Map(candidates.map((c) => [c.code, c]));
  const normalized = normalizeText(description);
  const scopes: ScopeCandidate[] = [];
  const notes: string[] = [];
  for (const s of ai.scopes) {
    const a = byCode.get(s.assemblyCode);
    if (!a) {
      notes.push(`Ignored unknown assembly code "${s.assemblyCode}" suggested by AI.`);
      continue;
    }
    if (scopes.some((x) => x.assemblyCode === a.code)) continue;
    const allowed = new Map(a.inputs.map((i) => [i.key, i]));
    const inputs: ScopeInputGuess[] = [];
    for (const i of s.inputs) {
      if (!allowed.has(i.key) || inputs.some((x) => x.key === i.key)) continue;
      if (i.value === null) {
        inputs.push({ key: i.key, value: null, source: "REQUIRED" });
        continue;
      }
      // Guard against fabricated quantities: the evidence must exist in the description and contain a number.
      const evidence = normalizeText(i.evidence).trim();
      const supported = evidence.length > 0 && normalized.includes(evidence) && /\d/.test(evidence);
      if (supported && i.value >= 0 && Number.isFinite(i.value)) {
        inputs.push({ key: i.key, value: i.value, source: "DESCRIPTION", note: `“${i.evidence.slice(0, 120)}”` });
      } else {
        inputs.push({ key: i.key, value: null, source: "REQUIRED", note: `AI suggested ${i.value} but it isn't stated in the description — please confirm.` });
      }
    }
    scopes.push({
      assemblyCode: a.code,
      trade: a.tradeKey,
      reason: `AI — ${s.reason}`.slice(0, 400),
      confidence: s.confidence,
      selected: true,
      inputs,
    });
  }
  for (const pm of ai.possibleMissing) {
    const a = byCode.get(pm.assemblyCode);
    if (!a || scopes.some((x) => x.assemblyCode === a.code)) continue;
    scopes.push({ assemblyCode: a.code, trade: a.tradeKey, reason: `Possibly needed — ${pm.reason}`.slice(0, 400), confidence: "low", selected: false, inputs: [] });
  }
  return ScopeInterpretationSchema.parse({
    provider: "anthropic",
    projectType: ai.projectType.slice(0, 80),
    summary: ai.summary.slice(0, 600),
    trades: [...new Set(scopes.filter((s) => s.selected).map((s) => s.trade))],
    scopes,
    questions: ai.questions.slice(0, 30).map((q) => q.slice(0, 300)),
    notes,
  });
}

async function interpretWithAnthropic(tx: Tx, companyId: string, description: string): Promise<ScopeInterpretation> {
  const keyword = interpretWithKeywords(description);
  const candidates = await candidateAssemblies(tx, companyId, description, keyword.scopes.map((s) => s.assemblyCode));
  const catalog = candidates
    .map((c) => `${c.code} | ${c.name} | trade=${c.tradeKey} | unit=${c.estimateUnit} | inputs: ${c.inputs.map((i) => `${i.key} (${i.label}, ${i.unit})`).join("; ")}`)
    .join("\n");
  const client = new Anthropic();
  const response = await client.messages.parse(
    {
      model: AI_MODEL,
      max_tokens: 8000,
      output_config: { effort: "low", format: zodOutputFormat(AiScopeOutputSchema) },
      system: SYSTEM,
      messages: [{ role: "user", content: `CATALOG (code | name | trade | unit | inputs):\n${catalog}\n\nPROJECT DESCRIPTION:\n${description}` }],
    },
    { timeout: 45_000 },
  );
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("AI did not return a usable interpretation");
  return validateAiOutput(response.parsed_output, candidates, description);
}

export async function interpretScope(
  tx: Tx,
  args: { companyId: string; description: string; aiEntitled: boolean },
): Promise<ScopeInterpretation> {
  const description = args.description.trim().slice(0, 4000);
  if (args.aiEntitled && isAiEnabled()) {
    try {
      return await interpretWithAnthropic(tx, args.companyId, description);
    } catch (e) {
      const fallback = interpretWithKeywords(description);
      fallback.notes.unshift(`AI interpretation unavailable (${e instanceof Error ? e.message.slice(0, 120) : "error"}). Used keyword interpretation.`);
      return fallback;
    }
  }
  const result = interpretWithKeywords(description);
  if (!isAiEnabled()) result.notes.unshift("AI is not configured — scopes were identified with Industry's keyword interpreter.");
  else if (!args.aiEntitled) result.notes.unshift("AI scope assistance is included in Pro. Scopes were identified with Industry's keyword interpreter.");
  return result;
}

// ── Resolution against the catalog for the Scope Confirmation screen ──

export interface ScopeProposalInput {
  key: string;
  label: string;
  unit: string;
  required: boolean;
  help?: string;
  value: number | null;
  source: ScopeInputGuess["source"];
  note?: string;
}

export interface ScopeProposalItem {
  assemblyId: string;
  assemblyCode: string;
  name: string;
  description: string | null;
  trade: string;
  tradeLabel: string;
  estimateUnit: string;
  reason: string;
  confidence: "high" | "medium" | "low";
  selected: boolean;
  inputs: ScopeProposalInput[];
  modifiers: { key: string; label: string; options: { key: string; label: string }[]; selected: string }[];
}

export async function resolveScopeProposal(tx: Tx, companyId: string, interp: ScopeInterpretation): Promise<ScopeProposalItem[]> {
  const codes = interp.scopes.map((s) => s.assemblyCode);
  if (codes.length === 0) return [];
  const rows = await tx<{ id: string; code: string; name: string; description: string | null; tradeKey: string; estimateUnit: string; inputs: InputVariableDef[] }[]>`
    select distinct on (code) id, code, name, description, trade_key, estimate_unit, inputs from assemblies
    where code = any(${codes}) and ((company_id = ${companyId} and status <> 'DEPRECATED') or (company_id is null and status = 'PUBLISHED'))
    order by code, (company_id is not null) desc, version desc`;
  const mods = rows.length
    ? await tx<{ assemblyId: string; modifierKey: string; label: string; options: { key: string; label: string; isDefault: boolean }[] }[]>`
        select m.assembly_id, m.modifier_key, m.label,
               coalesce(json_agg(json_build_object('key', o.option_key, 'label', o.label, 'isDefault', o.is_default) order by o.display_order), '[]') as options
        from assembly_modifiers m join modifier_options o on o.modifier_id = m.id
        where m.assembly_id = any(${rows.map((r) => r.id)})
        group by m.id, m.assembly_id, m.modifier_key, m.label, m.display_order order by m.display_order`
    : [];
  const out: ScopeProposalItem[] = [];
  for (const s of interp.scopes) {
    const a = rows.find((r) => r.code === s.assemblyCode);
    if (!a) continue;
    const inputs: ScopeProposalInput[] = a.inputs.map((def) => {
      const g = s.inputs.find((i) => i.key === def.key);
      if (g && g.value !== null) return { ...def, value: g.value, source: g.source, note: g.note };
      if (def.defaultValue !== undefined && def.defaultValue !== null && (!g || g.source !== "REQUIRED"))
        return { ...def, value: def.defaultValue, source: "DEFAULT", note: g?.note ?? "Catalog default — confirm" };
      return { ...def, value: null, source: def.required ? "REQUIRED" : "DEFAULT", note: g?.note };
    });
    out.push({
      assemblyId: a.id,
      assemblyCode: a.code,
      name: a.name,
      description: a.description,
      trade: a.tradeKey,
      tradeLabel: tradeLabel(a.tradeKey),
      estimateUnit: a.estimateUnit,
      reason: s.reason,
      confidence: s.confidence,
      selected: s.selected,
      inputs,
      modifiers: mods
        .filter((m) => m.assemblyId === a.id)
        .map((m) => ({
          key: m.modifierKey,
          label: m.label,
          options: m.options.map((o) => ({ key: o.key, label: o.label })),
          selected: s.modifierSelections?.[m.modifierKey] ?? m.options.find((o) => o.isDefault)?.key ?? m.options[0]?.key ?? "",
        })),
    });
  }
  return out;
}

export type { ModifierSnapshot };
