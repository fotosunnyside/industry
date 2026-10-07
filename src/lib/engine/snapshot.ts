/**
 * Estimate snapshots.
 *
 * When an assembly is added to an estimate, everything needed to recalculate
 * it is frozen into a snapshot. Catalog changes never alter an existing
 * estimate. "Update to latest catalog" is an explicit action that first shows
 * the differences produced by diffSnapshots().
 */
import type { AssemblySnapshot, ComponentSnapshot } from "./types";

export interface SnapshotChange {
  kind:
    | "VERSION"
    | "COMPONENT_ADDED"
    | "COMPONENT_REMOVED"
    | "FORMULA"
    | "WASTE"
    | "UNIT"
    | "PRICE"
    | "LABOR_RATE"
    | "PRODUCTIVITY"
    | "MODIFIERS"
    | "INPUTS";
  componentKey?: string;
  label: string;
  before?: string | number | null;
  after?: string | number | null;
}

/** Deep-freeze a snapshot so in-memory code can't accidentally mutate historical data. */
export function freezeSnapshot<T>(obj: T): T {
  if (obj && typeof obj === "object" && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj as Record<string, unknown>)) freezeSnapshot(v);
  }
  return obj;
}

export function cloneSnapshot(s: AssemblySnapshot): AssemblySnapshot {
  return JSON.parse(JSON.stringify(s)) as AssemblySnapshot;
}

function priceStr(c: ComponentSnapshot): string | null {
  if (!c.price || c.price.status !== "RESOLVED") return "PRICE REQUIRED";
  return `${c.price.unitCost?.toFixed(2)}/${c.price.unit} (${c.price.sourceName ?? c.price.sourceType})`;
}

export function diffSnapshots(before: AssemblySnapshot, after: AssemblySnapshot): SnapshotChange[] {
  const changes: SnapshotChange[] = [];
  if (before.version !== after.version) {
    changes.push({ kind: "VERSION", label: "Catalog version", before: `v${before.version}`, after: `v${after.version}` });
  }
  const bMap = new Map(before.components.map((c) => [c.key, c]));
  const aMap = new Map(after.components.map((c) => [c.key, c]));
  for (const [key, c] of aMap) {
    const old = bMap.get(key);
    if (!old) {
      changes.push({ kind: "COMPONENT_ADDED", componentKey: key, label: `Added: ${c.name}` });
      continue;
    }
    if (old.quantityFormula !== c.quantityFormula)
      changes.push({ kind: "FORMULA", componentKey: key, label: `${c.name} formula`, before: old.quantityFormula, after: c.quantityFormula });
    if (old.wastePercent !== c.wastePercent)
      changes.push({ kind: "WASTE", componentKey: key, label: `${c.name} waste %`, before: old.wastePercent, after: c.wastePercent });
    if (old.unit !== c.unit) changes.push({ kind: "UNIT", componentKey: key, label: `${c.name} unit`, before: old.unit, after: c.unit });
    const pb = priceStr(old);
    const pa = priceStr(c);
    if (c.costType !== "LABOR" && pb !== pa) changes.push({ kind: "PRICE", componentKey: key, label: `${c.name} price`, before: pb, after: pa });
    if (c.costType === "LABOR") {
      const rb = old.laborRate?.hourlyCost ?? null;
      const ra = c.laborRate?.hourlyCost ?? null;
      if (rb !== ra) changes.push({ kind: "LABOR_RATE", componentKey: key, label: `${c.name} labor rate`, before: rb, after: ra });
      const hb = old.productivity?.hoursPerUnit ?? null;
      const ha = c.productivity?.hoursPerUnit ?? null;
      if (hb !== ha) changes.push({ kind: "PRODUCTIVITY", componentKey: key, label: `${c.name} productivity (hr/unit)`, before: hb, after: ha });
    }
  }
  for (const [key, c] of bMap) {
    if (!aMap.has(key)) changes.push({ kind: "COMPONENT_REMOVED", componentKey: key, label: `Removed: ${c.name}` });
  }
  if (JSON.stringify(before.modifiers) !== JSON.stringify(after.modifiers))
    changes.push({ kind: "MODIFIERS", label: "Modifier definitions changed" });
  if (JSON.stringify(before.inputs) !== JSON.stringify(after.inputs))
    changes.push({ kind: "INPUTS", label: "Measurement inputs changed" });
  return changes;
}
