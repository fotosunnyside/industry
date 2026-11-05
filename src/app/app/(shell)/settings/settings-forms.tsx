"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Copy, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { DemoBadge } from "@/components/app/status-badge";
import { TIER_LABEL, validateTierOrder, type PriceTier } from "@/lib/engine";
import { changePasswordAction } from "@/lib/actions/auth";
import {
  inviteMemberAction,
  removeMemberAction,
  setDataContributionAction,
  setDevelopmentPlanAction,
  updateCompanyBrandingAction,
  updateEstimatingDefaultsAction,
  updateMemberRoleAction,
  updateProfileAction,
  updateProposalDefaultsAction,
} from "@/lib/actions/company";
import { createLaborRoleAction, setCompanyLaborRateAction, setCompanyProductivityAction } from "@/lib/actions/catalog";
import { startCheckoutAction } from "@/lib/actions/billing";
import { cn } from "@/lib/utils";

type Result = { ok: boolean; error?: string };

function useSubmit() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const submit = (fn: () => Promise<Result>, success = "Saved") =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? "Something went wrong.");
      else {
        toast.success(success);
        router.refresh();
      }
    });
  return { pending, submit };
}

function Field({ label, name, defaultValue, type = "text", hint, className, ...rest }: { label: string; name: string; defaultValue?: string | number | null; type?: string; hint?: string; className?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "defaultValue">) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} type={type} defaultValue={defaultValue ?? ""} {...rest} />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function SaveButton({ pending, label = "Save changes", disabled }: { pending: boolean; label?: string; disabled?: boolean }) {
  return (
    <Button type="submit" variant="brand" disabled={pending || disabled} className="w-full sm:w-auto">
      {pending && <Loader2 className="size-4 animate-spin" />} {label}
    </Button>
  );
}

export function ProfileForm({ fullName, email }: { fullName: string; email: string }) {
  const { pending, submit } = useSubmit();
  return (
    <form action={(fd) => submit(() => updateProfileAction(fd))} className="grid gap-4 sm:grid-cols-2">
      <Field label="Full name" name="fullName" defaultValue={fullName} required autoComplete="name" />
      <Field label="Email" name="email" defaultValue={email} disabled hint="Contact support to change your sign-in email." />
      <div className="sm:col-span-2"><SaveButton pending={pending} /></div>
    </form>
  );
}

export interface CompanyValues {
  name: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  addressLine1: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  licenseNumber: string | null;
  accentColor: string;
  proposalFooter: string | null;
  defaultTerms: string | null;
}

export function CompanyForm({ values, canBrand, canEdit, logoUrl }: { values: CompanyValues; canBrand: boolean; canEdit: boolean; logoUrl: string | null }) {
  const { pending, submit } = useSubmit();
  const [color, setColor] = useState(values.accentColor);
  return (
    <form action={(fd) => submit(() => updateCompanyBrandingAction(fd))} className="grid gap-4 sm:grid-cols-2">
      <fieldset disabled={!canEdit} className="contents">
        <Field label="Company name" name="name" defaultValue={values.name} required className="sm:col-span-2" />
        <Field label="Phone" name="phone" type="tel" defaultValue={values.phone} />
        <Field label="Email" name="email" type="email" defaultValue={values.email} />
        <Field label="Website" name="website" defaultValue={values.website} />
        <Field label="License number" name="licenseNumber" defaultValue={values.licenseNumber} />
        <Field label="Street address" name="addressLine1" defaultValue={values.addressLine1} className="sm:col-span-2" />
        <Field label="City" name="city" defaultValue={values.city} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="State" name="state" defaultValue={values.state} />
          <Field label="ZIP" name="postalCode" defaultValue={values.postalCode} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="logo">Logo</Label>
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- authenticated file route, not optimizable */}
            {logoUrl && <img src={logoUrl} alt="" className="size-12 rounded-lg border object-contain" />}
            <Input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp" disabled={!canBrand || !canEdit} />
          </div>
          {!canBrand && <p className="text-xs text-muted-foreground">Custom logo and colors are included in Solo and above.</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="accentColor">Proposal accent color</Label>
          <div className="flex items-center gap-2">
            <input type="color" aria-label="Pick accent color" value={color} onChange={(e) => setColor(e.target.value.toUpperCase())} disabled={!canBrand || !canEdit} className="h-10 w-12 rounded border" />
            <Input id="accentColor" name="accentColor" value={color} onChange={(e) => setColor(e.target.value)} disabled={!canBrand || !canEdit} />
            {!canBrand && <input type="hidden" name="accentColor" value={color} />}
          </div>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="defaultTerms">Default proposal terms</Label>
          <Textarea id="defaultTerms" name="defaultTerms" rows={5} defaultValue={values.defaultTerms ?? ""} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="proposalFooter">Proposal footer</Label>
          <Textarea id="proposalFooter" name="proposalFooter" rows={2} defaultValue={values.proposalFooter ?? ""} />
        </div>
        {canEdit && <div className="sm:col-span-2"><SaveButton pending={pending} /></div>}
      </fieldset>
    </form>
  );
}

export interface DefaultsValues {
  overheadPercent: number;
  pricingMethod: "MARKUP" | "MARGIN";
  markupPercent: number;
  marginPercent: number;
  taxPercent: number;
  taxBasis: "SELLING_PRICE" | "MATERIALS" | "NONE";
  allowDemoPricing: boolean;
  supplierMaxAgeDays: number;
  actualMaxAgeDays: number;
  unitSystem: "imperial" | "metric";
  tierOrder: PriceTier[];
}

export function EstimatingDefaultsForm({ values, canEdit }: { values: DefaultsValues; canEdit: boolean }) {
  const { pending, submit } = useSubmit();
  const [method, setMethod] = useState(values.pricingMethod);
  const [demo, setDemo] = useState(values.allowDemoPricing);
  const [tiers, setTiers] = useState<PriceTier[]>(values.tierOrder);
  const tierError = validateTierOrder(tiers);
  const move = (i: number, d: -1 | 1) => setTiers((t) => {
    const n = [...t];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    return n;
  });
  const select = "h-10 w-full rounded-lg border bg-white px-3 text-sm";
  return (
    <form
      action={(fd) => {
        fd.set("tierOrder", tiers.join(","));
        fd.set("pricingMethod", method);
        if (demo) fd.set("allowDemoPricing", "on");
        else fd.delete("allowDemoPricing");
        submit(() => updateEstimatingDefaultsAction(fd));
      }}
      className="space-y-6"
    >
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Overhead %" name="overheadPercent" type="number" step="0.1" min={0} max={300} defaultValue={values.overheadPercent} hint="Applied to direct cost." />
        <div className="space-y-1.5">
          <Label>Profit method</Label>
          <div className="grid grid-cols-2 rounded-lg border bg-white p-0.5 text-sm" role="radiogroup">
            {(["MARKUP", "MARGIN"] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)} className={cn("rounded-md py-2 font-medium", method === m ? "bg-navy text-white" : "text-muted-foreground")}>
                {m === "MARKUP" ? "Markup" : "Gross margin"}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{method === "MARKUP" ? "Price = cost × (1 + markup)." : "Price = cost ÷ (1 − margin)."}</p>
        </div>
        {method === "MARKUP" ? (
          <Field key="markup" label="Markup %" name="markupPercent" type="number" step="0.1" min={0} max={1000} defaultValue={values.markupPercent} />
        ) : (
          <Field key="margin" label="Gross margin %" name="marginPercent" type="number" step="0.1" min={0} max={99.99} defaultValue={values.marginPercent} />
        )}
        <input type="hidden" name={method === "MARKUP" ? "marginPercent" : "markupPercent"} value={method === "MARKUP" ? values.marginPercent : values.markupPercent} />
        <Field label="Sales tax %" name="taxPercent" type="number" step="0.001" min={0} max={50} defaultValue={values.taxPercent} />
        <div className="space-y-1.5">
          <Label htmlFor="taxBasis">Tax applies to</Label>
          <select id="taxBasis" name="taxBasis" defaultValue={values.taxBasis} className={select}>
            <option value="SELLING_PRICE">Full selling price</option>
            <option value="MATERIALS">Materials only</option>
            <option value="NONE">No tax</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="unitSystem">Units</Label>
          <select id="unitSystem" name="unitSystem" defaultValue={values.unitSystem} className={select}>
            <option value="imperial">Imperial (SF, LF, CY)</option>
            <option value="metric">Metric (m², m, m³)</option>
          </select>
        </div>
        <Field label="Supplier prices are current for (days)" name="supplierMaxAgeDays" type="number" min={7} max={3650} defaultValue={values.supplierMaxAgeDays} />
        <Field label="Job actuals are current for (days)" name="actualMaxAgeDays" type="number" min={30} max={3650} defaultValue={values.actualMaxAgeDays} />
        <div className="flex items-start justify-between gap-3 rounded-xl border bg-white p-3 sm:col-span-2 lg:col-span-3">
          <div>
            <div className="flex items-center gap-2 font-medium">Allow demo pricing <DemoBadge /></div>
            <p className="text-sm text-muted-foreground">When no real price exists, use fictional demo data so you can explore the app. Demo prices are always labeled and never used for confidence. Turn off before bidding real work.</p>
          </div>
          <Switch checked={demo} onCheckedChange={setDemo} aria-label="Allow demo pricing" />
        </div>
      </fieldset>

      <div className="space-y-2">
        <div>
          <h3 className="font-semibold text-navy">Price selection order</h3>
          <p className="text-sm text-muted-foreground">Which source wins when several prices exist. Your own costs always rank above reference data, and demo data is always last.</p>
        </div>
        <ol className="divide-y rounded-xl border bg-white">
          {tiers.map((t, i) => (
            <li key={t} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="w-5 text-right font-semibold text-muted-foreground tabular">{i + 1}</span>
              <span className="flex-1">{TIER_LABEL[t]}</span>
              <Button type="button" size="icon" variant="ghost" aria-label={`Move ${TIER_LABEL[t]} up`} disabled={!canEdit || i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></Button>
              <Button type="button" size="icon" variant="ghost" aria-label={`Move ${TIER_LABEL[t]} down`} disabled={!canEdit || i === tiers.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></Button>
            </li>
          ))}
        </ol>
        {tierError && <p className="text-sm font-medium text-red-700">{tierError}</p>}
      </div>
      {canEdit && <SaveButton pending={pending} disabled={!!tierError} />}
    </form>
  );
}

export function ProposalDefaultsForm({ validityDays, exclusions, schedule, canEdit }: { validityDays: number; exclusions: string | null; schedule: { label: string; percent: number }[]; canEdit: boolean }) {
  const { pending, submit } = useSubmit();
  const [rows, setRows] = useState(schedule.length ? schedule : [{ label: "Deposit", percent: 50 }, { label: "On completion", percent: 50 }]);
  const total = rows.reduce((a, r) => a + (Number(r.percent) || 0), 0);
  return (
    <form
      action={(fd) => {
        fd.set("schedule", JSON.stringify(rows.map((r) => ({ label: r.label, percent: Number(r.percent) }))));
        submit(() => updateProposalDefaultsAction(fd));
      }}
      className="space-y-4"
    >
      <fieldset disabled={!canEdit} className="space-y-4">
        <Field label="Proposals are valid for (days)" name="proposalValidityDays" type="number" min={1} max={365} defaultValue={validityDays} className="max-w-xs" />
        <div className="space-y-1.5">
          <Label htmlFor="defaultExclusions">Default exclusions</Label>
          <Textarea id="defaultExclusions" name="defaultExclusions" rows={4} defaultValue={exclusions ?? ""} placeholder="Permits and engineering unless listed. Hidden damage. Utility relocation." />
        </div>
        <div className="space-y-2">
          <Label>Default payment schedule</Label>
          {rows.map((r, i) => (
            <div key={i} className="flex gap-2">
              <Input aria-label="Milestone" value={r.label} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <div className="relative w-28 shrink-0">
                <Input aria-label="Percent" type="number" min={0} max={100} value={r.percent} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, percent: Number(e.target.value) } : x)))} className="pr-7" />
                <span className="absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">%</span>
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label="Remove milestone" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
            </div>
          ))}
          <div className="flex items-center justify-between text-sm">
            <Button type="button" variant="outline" size="sm" onClick={() => setRows([...rows, { label: "", percent: 0 }])} disabled={rows.length >= 12}>Add milestone</Button>
            <span className={cn("font-medium tabular", Math.abs(total - 100) > 0.01 && rows.length ? "text-red-700" : "text-muted-foreground")}>Total {total}%</span>
          </div>
        </div>
      </fieldset>
      {canEdit && <SaveButton pending={pending} />}
    </form>
  );
}

export interface LaborRow {
  id: string;
  name: string;
  tradeKey: string | null;
  isCompanyRole: boolean;
  referenceRate: number | null;
  referenceDemo: boolean;
  company: { baseWage: number; payrollBurdenPct: number; workersCompPct: number; benefitsPerHour: number; otherBurdenPct: number; burdenedRate: number } | null;
}

export function LaborRates({ rows, canEdit }: { rows: LaborRow[]; canEdit: boolean }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [newRole, setNewRole] = useState("");
  const { pending, submit } = useSubmit();
  return (
    <div className="space-y-3">
      <div tabIndex={0} className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-steel/60 text-left text-xs text-muted-foreground uppercase">
            <tr><th className="px-3 py-2 font-semibold">Role</th><th className="px-3 py-2 text-right font-semibold">Reference rate</th><th className="px-3 py-2 text-right font-semibold">Your burdened rate</th><th className="px-3 py-2" /></tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="px-3 py-2.5 font-medium">{r.name}{r.isCompanyRole && <span className="ml-1 rounded bg-brand/20 px-1 text-xs font-semibold text-navy">Company</span>}</td>
                <td className="px-3 py-2.5 text-right tabular">{r.referenceRate === null ? <span className="text-xs font-semibold text-amber-700">PRICE REQUIRED</span> : <>${r.referenceRate.toFixed(2)}/hr {r.referenceDemo && <DemoBadge />}</>}</td>
                <td className="px-3 py-2.5 text-right font-semibold tabular">
                  {editing === r.id ? (
                    <form
                      className="grid grid-cols-2 gap-2 text-left sm:grid-cols-5"
                      action={(fd) => {
                        const n = (k: string) => Number(fd.get(k) || 0);
                        submit(async () => {
                          const res = await setCompanyLaborRateAction(r.id, { baseWage: n("baseWage"), payrollBurdenPct: n("payrollBurdenPct"), workersCompPct: n("workersCompPct"), benefitsPerHour: n("benefitsPerHour"), otherBurdenPct: n("otherBurdenPct") });
                          if (res.ok) setEditing(null);
                          return res;
                        }, "Labor rate saved");
                      }}
                    >
                      <Field label="Base wage $/hr" name="baseWage" type="number" step="0.01" min={0} required defaultValue={r.company?.baseWage ?? ""} />
                      <Field label="Payroll tax %" name="payrollBurdenPct" type="number" step="0.1" min={0} defaultValue={r.company?.payrollBurdenPct ?? 10} />
                      <Field label="Workers comp %" name="workersCompPct" type="number" step="0.1" min={0} defaultValue={r.company?.workersCompPct ?? ""} />
                      <Field label="Benefits $/hr" name="benefitsPerHour" type="number" step="0.01" min={0} defaultValue={r.company?.benefitsPerHour ?? ""} />
                      <Field label="Other %" name="otherBurdenPct" type="number" step="0.1" min={0} defaultValue={r.company?.otherBurdenPct ?? ""} />
                      <div className="col-span-2 flex gap-2 sm:col-span-5">
                        <SaveButton pending={pending} label="Save rate" />
                        <Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                      </div>
                    </form>
                  ) : r.company ? (
                    <>${r.company.burdenedRate.toFixed(2)}/hr<div className="text-xs font-normal text-muted-foreground">${r.company.baseWage.toFixed(2)} base + burden</div></>
                  ) : (
                    <span className="text-xs font-normal text-muted-foreground">Using reference</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {canEdit && editing !== r.id && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => setEditing(r.id)}>{r.company ? "Edit" : "Set rate"}</Button>
                      {r.company && <Button size="sm" variant="ghost" onClick={() => submit(() => setCompanyLaborRateAction(r.id, null), "Reverted to reference rate")}>Reset</Button>}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canEdit && (
        <form className="flex max-w-md gap-2" action={() => submit(async () => { const res = await createLaborRoleAction(newRole); if (res.ok) setNewRole(""); return res; }, "Role added")}>
          <Input value={newRole} onChange={(e) => setNewRole(e.target.value)} placeholder="Add a company labor role (e.g. Lead Installer)" aria-label="New labor role" />
          <Button type="submit" variant="outline" disabled={pending || newRole.trim().length < 2}>Add</Button>
        </form>
      )}
    </div>
  );
}

export interface ProductivityRow {
  id: string;
  activity: string;
  tradeKey: string;
  unit: string;
  reference: number | null;
  referenceDemo: boolean;
  company: number | null;
}

export function ProductivityTable({ rows, canEdit }: { rows: ProductivityRow[]; canEdit: boolean }) {
  const { pending, submit } = useSubmit();
  const [values, setValues] = useState<Record<string, string>>({});
  return (
    <div tabIndex={0} className="overflow-x-auto rounded-xl border bg-white">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-steel/60 text-left text-xs text-muted-foreground uppercase">
          <tr><th className="px-3 py-2 font-semibold">Activity</th><th className="px-3 py-2 text-right font-semibold">Reference hrs/unit</th><th className="px-3 py-2 text-right font-semibold">Your hrs/unit</th><th className="px-3 py-2" /></tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => {
            const v = values[r.id] ?? (r.company === null ? "" : String(r.company));
            const changed = v !== (r.company === null ? "" : String(r.company));
            return (
              <tr key={r.id}>
                <td className="px-3 py-2"><div className="font-medium">{r.activity}</div><div className="text-xs text-muted-foreground">per {r.unit}</div></td>
                <td className="px-3 py-2 text-right tabular">{r.reference === null ? <span className="text-xs font-semibold text-amber-700">PRODUCTIVITY REQUIRED</span> : <>{r.reference.toFixed(3)} {r.referenceDemo && <DemoBadge />}</>}</td>
                <td className="px-3 py-2 text-right">
                  <Input aria-label={`Your hours per ${r.unit} for ${r.activity}`} type="number" step="0.001" min={0} className="ml-auto h-9 w-28 text-right" value={v} placeholder="—" disabled={!canEdit} onChange={(e) => setValues({ ...values, [r.id]: e.target.value })} />
                </td>
                <td className="px-3 py-2 text-right whitespace-nowrap">
                  {canEdit && changed && (
                    <Button size="sm" variant="brand" disabled={pending} onClick={() => submit(() => setCompanyProductivityAction(r.id, v === "" ? null : Number(v)), "Production rate saved")}>Save</Button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export interface MemberRow { id: string; userId: string; name: string | null; email: string; role: string }
export interface InviteRow { id: string; email: string; role: string; expiresAt: string | Date }

export function TeamManager({ members, invites, currentUserId, canManage, canInvite }: { members: MemberRow[]; invites: InviteRow[]; currentUserId: string; canManage: boolean; canInvite: boolean }) {
  const { pending, submit } = useSubmit();
  const [link, setLink] = useState<string | null>(null);
  return (
    <div className="space-y-5">
      <ul className="divide-y rounded-xl border bg-white">
        {members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{m.name ?? m.email}{m.userId === currentUserId && <span className="ml-1 text-xs text-muted-foreground">(you)</span>}</div>
              <div className="truncate text-xs text-muted-foreground">{m.email}</div>
            </div>
            {canManage && m.userId !== currentUserId ? (
              <>
                <select aria-label={`Role for ${m.email}`} defaultValue={m.role} disabled={pending} onChange={(e) => submit(() => updateMemberRoleAction(m.id, e.target.value), "Role updated")} className="h-9 rounded-lg border bg-white px-2 text-sm">
                  {["OWNER", "ADMIN", "ESTIMATOR", "VIEWER"].map((r) => <option key={r} value={r}>{r[0] + r.slice(1).toLowerCase()}</option>)}
                </select>
                <Button size="icon" variant="ghost" aria-label={`Remove ${m.email}`} disabled={pending} onClick={() => { if (confirm(`Remove ${m.email} from the company?`)) submit(() => removeMemberAction(m.id), "Member removed"); }}><Trash2 className="size-4" /></Button>
              </>
            ) : (
              <span className="rounded-full bg-steel px-2 py-0.5 text-xs font-semibold">{m.role}</span>
            )}
          </li>
        ))}
      </ul>
      {invites.length > 0 && (
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-navy">Pending invitations</h3>
          <ul className="divide-y rounded-xl border bg-white text-sm">
            {invites.map((i) => <li key={i.id} className="flex justify-between px-3 py-2"><span>{i.email}</span><span className="text-xs text-muted-foreground">{i.role} · expires {new Date(i.expiresAt).toLocaleDateString()}</span></li>)}
          </ul>
        </div>
      )}
      {canManage && (
        canInvite ? (
          <form
            className="grid gap-2 sm:grid-cols-[1fr_160px_auto]"
            action={(fd) => submit(async () => {
              const res = await inviteMemberAction(fd);
              if (res.ok) setLink(res.data?.link ?? null);
              return res;
            }, "Invitation sent")}
          >
            <Input name="email" type="email" required placeholder="teammate@company.com" aria-label="Invite email" />
            <select name="role" defaultValue="ESTIMATOR" aria-label="Invite role" className="h-10 rounded-lg border bg-white px-3 text-sm">
              <option value="ADMIN">Admin</option>
              <option value="ESTIMATOR">Estimator</option>
              <option value="VIEWER">Viewer</option>
            </select>
            <SaveButton pending={pending} label="Send invite" />
          </form>
        ) : (
          <p className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">Inviting teammates is included in the Company plan.</p>
        )
      )}
      {link && (
        <div className="rounded-xl border border-brand/50 bg-brand/10 p-3 text-sm">
          <div className="font-semibold text-navy">Email isn&apos;t configured — share this invitation link directly:</div>
          <div className="mt-1 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-white px-2 py-1 text-xs">{link}</code>
            <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(link); toast.success("Link copied"); }}><Copy className="size-4" /> Copy</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function PlanPicker({ current, interval: currentInterval, stripeEnabled, canManage, plans }: { current: string; interval: "MONTHLY" | "YEARLY"; stripeEnabled: boolean; canManage: boolean; plans: { key: string; name: string; monthly: number; yearlyPerMonth: number; tagline: string; features: string[] }[] }) {
  const { pending, submit } = useSubmit();
  const [interval, setInterval] = useState(currentInterval);
  const choose = (key: string) => {
    if (stripeEnabled && key !== "FREE") {
      submit(async () => {
        const res = await startCheckoutAction(key, interval);
        if (res.ok && res.data) window.location.href = res.data.url;
        return res;
      }, "Opening checkout…");
    } else {
      submit(() => setDevelopmentPlanAction(key, interval), "Plan updated");
    }
  };
  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-lg border bg-white p-0.5 text-sm" role="radiogroup" aria-label="Billing interval">
        {(["MONTHLY", "YEARLY"] as const).map((i) => (
          <button key={i} type="button" role="radio" aria-checked={interval === i} onClick={() => setInterval(i)} className={cn("rounded-md px-3 py-1.5 font-medium", interval === i ? "bg-navy text-white" : "text-muted-foreground")}>
            {i === "MONTHLY" ? "Monthly" : "Yearly (save ~17%)"}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {plans.map((p) => {
          const active = p.key === current;
          const price = interval === "YEARLY" ? p.yearlyPerMonth : p.monthly;
          return (
            <div key={p.key} className={cn("flex flex-col rounded-2xl border bg-white p-4", active && "ring-2 ring-brand")}>
              <div className="font-display text-lg font-bold text-navy">{p.name}</div>
              <div className="text-2xl font-bold tabular">${price}<span className="text-sm font-normal text-muted-foreground">/mo</span></div>
              <p className="mb-2 text-xs text-muted-foreground">{p.tagline}</p>
              <ul className="mb-3 flex-1 space-y-1 text-sm">{p.features.map((f) => <li key={f}>• {f}</li>)}</ul>
              {active ? (
                <Button disabled variant="outline">Current plan</Button>
              ) : (
                <Button variant={p.key === "PRO" ? "brand" : "outline"} disabled={!canManage || pending} onClick={() => choose(p.key)}>
                  {pending && <Loader2 className="size-4 animate-spin" />} {p.key === "FREE" ? "Downgrade" : `Choose ${p.name}`}
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DataContributionToggle({ optIn, canEdit }: { optIn: boolean; canEdit: boolean }) {
  const { pending, submit } = useSubmit();
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border bg-white p-4">
      <div className="space-y-1 text-sm">
        <div className="font-semibold text-navy">Contribute anonymized cost data</div>
        <p className="text-muted-foreground">
          When on, aggregated and anonymized unit costs from your confirmed invoices and completed jobs may help improve Industry reference prices (only items bought by at least 3 companies are ever combined). Client names, addresses, documents and
          individual estimates are never shared. You can turn this off at any time; it is off by default.
        </p>
      </div>
      <Switch checked={optIn} disabled={!canEdit || pending} onCheckedChange={(v) => submit(() => setDataContributionAction(v), v ? "Thanks — opted in" : "Opted out")} aria-label="Contribute anonymized cost data" />
    </div>
  );
}

export function PasswordForm({ local }: { local: boolean }) {
  const [pending, start] = useTransition();
  return (
    <form
      className="grid max-w-md gap-3"
      action={(fd) => start(async () => {
        const res = await changePasswordAction(fd);
        if (res.ok) toast.success("Password updated");
        else toast.error(res.error ?? "Couldn't update password.");
      })}
    >
      {local && <Field label="Current password" name="current" type="password" autoComplete="current-password" required />}
      <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={10} required hint="At least 10 characters." />
      <Field label="Confirm new password" name="confirm" type="password" autoComplete="new-password" minLength={10} required />
      <SaveButton pending={pending} label="Update password" />
    </form>
  );
}
