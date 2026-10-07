"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/lib/db";
import { getCurrentUser, requireEditor } from "@/lib/auth/context";
import { AssemblyDraftSchema, type AssemblyDraft } from "@/lib/assembly-draft";
import { AssemblyValidationError, loadDraft, saveAssembly, snapshotFromDraft } from "@/lib/data/assemblies";
import { pricingContextFor, logActivity } from "@/lib/data/estimates";
import { calculateAssembly, type AssemblyResult } from "@/lib/engine";
import { run, UserError, type ActionResult } from "./helpers";

function wrapValidation<T>(fn: () => Promise<T>): Promise<T> {
  return fn().catch((e) => {
    if (e instanceof AssemblyValidationError) throw new UserError(e.message);
    throw e;
  });
}

/** Company assembly builder save. Company assemblies are private to the company. */
export async function saveCompanyAssemblyAction(existingId: string | null, draft: AssemblyDraft, status: "DRAFT" | "PUBLISHED"): Promise<ActionResult<{ id: string; version: number }>> {
  return run(async () => {
    const ctx = await requireEditor();
    if (!ctx.can.reusableAssemblies) throw new UserError("Custom and reusable assemblies are included in Solo and above.");
    const d = AssemblyDraftSchema.parse(draft);
    const res = await withTenant(ctx.user.id, (tx) =>
      wrapValidation(async () => {
        const saved = await saveAssembly(tx, { companyId: ctx.company.id, userId: ctx.user.id, existingId, draft: d, status });
        await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "assembly", entityId: saved.id, action: "saved", summary: `Saved assembly ${d.name} (v${saved.version})` });
        return saved;
      }),
    );
    revalidatePath("/app/assemblies");
    return res;
  });
}

/** Duplicate an Industry (or company) assembly into an editable company copy. */
export async function duplicateAssemblyAction(assemblyId: string): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const ctx = await requireEditor();
    if (!ctx.can.reusableAssemblies) throw new UserError("Custom and reusable assemblies are included in Solo and above.");
    const res = await withTenant(ctx.user.id, (tx) =>
      wrapValidation(async () => {
        const loaded = await loadDraft(tx, assemblyId);
        if (!loaded) throw new UserError("Assembly not found.");
        const base = loaded.draft.code.replace(/^CO-/, "");
        let code = `CO-${base}`.slice(0, 40);
        const [exists] = await tx`select 1 from assemblies where company_id = ${ctx.company.id} and code = ${code} and is_current`;
        if (exists) code = `CO-${base}-${Date.now().toString(36).toUpperCase().slice(-4)}`.slice(0, 40);
        const saved = await saveAssembly(tx, {
          companyId: ctx.company.id,
          userId: ctx.user.id,
          draft: { ...loaded.draft, code, name: `${loaded.draft.name} (company)` },
          status: "PUBLISHED",
          sourceAssemblyId: assemblyId,
        });
        await logActivity(tx, { companyId: ctx.company.id, userId: ctx.user.id, entityType: "assembly", entityId: saved.id, action: "duplicated", summary: `Duplicated ${loaded.draft.name} into company assemblies` });
        return { id: saved.id };
      }),
    );
    revalidatePath("/app/assemblies");
    return res;
  });
}

export async function deprecateCompanyAssemblyAction(assemblyId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    await withTenant(ctx.user.id, async (tx) => {
      const [row] = await tx`update assemblies set status = 'DEPRECATED' where id = ${assemblyId} and company_id = ${ctx.company.id} returning id`;
      if (!row) throw new UserError("Only your company's assemblies can be retired.");
    });
    revalidatePath("/app/assemblies");
    return undefined;
  });
}

export async function toggleFavoriteAssemblyAction(lineageId: string, favorite: boolean): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireEditor();
    await withTenant(ctx.user.id, (tx) => tx`
      insert into company_assemblies (company_id, assembly_lineage_id, is_favorite) values (${ctx.company.id}, ${lineageId}, ${favorite})
      on conflict (company_id, assembly_lineage_id) do update set is_favorite = excluded.is_favorite`);
    revalidatePath("/app/assemblies");
    revalidatePath("/app");
    return undefined;
  });
}

/** Test Calculation for the builder (and the read-only assembly page): prices come from the company's real cost data. */
export async function testAssemblyAction(draft: AssemblyDraft, inputs: Record<string, number | null>, modifiers: Record<string, string>): Promise<ActionResult<AssemblyResult>> {
  return run(async () => {
    const user = await getCurrentUser();
    if (!user) throw new UserError("Please sign in.");
    const ctx = await requireEditor().catch(() => null);
    const d = AssemblyDraftSchema.parse(draft);
    const clean = z.record(z.string(), z.number().finite().nullable()).parse(inputs);
    return withTenant(user.id, async (tx) => {
      const pricing = ctx
        ? pricingContextFor(ctx.company.id, ctx.settings, ctx.company)
        : { companyId: "00000000-0000-0000-0000-000000000000", allowDemo: true };
      const snap = await snapshotFromDraft(tx, d, pricing);
      return calculateAssembly(snap, { inputs: clean, modifierSelections: modifiers });
    });
  });
}
