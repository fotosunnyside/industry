import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { SOURCE_TYPES } from "@/lib/engine";
import { saveSourceAction } from "@/lib/actions/admin";
import { date } from "@/lib/format";
import { ActionForm } from "../admin-client";
import { F, S } from "../forms";
import { AdminHeader, DataTable, Panel, Pill, STATUS_TONE } from "../ui";

export const metadata = { title: "Sources" };

export default async function SourcesPage() {
  const user = await requirePlatformAdmin();
  const rows = await withTenant(user.id, (tx) => tx<{ id: string; name: string; sourceType: string; sourceUrl: string | null; publisher: string | null; publicationDate: string | null; licenseNotes: string | null; verificationStatus: string; isDemo: boolean; retrievedAt: Date | null; observations: number }[]>`
    select s.id, s.name, s.source_type, s.source_url, s.publisher, s.publication_date, s.license_notes, s.verification_status, s.is_demo, s.retrieved_at,
      (select count(*)::int from pricing_observations o where o.source_id = s.id) as observations
    from pricing_sources s where s.company_id is null order by s.is_demo, s.name`);
  const types = SOURCE_TYPES.filter((t) => t !== "COMPANY_ENTERED").map((t) => ({ value: t, label: t.toLowerCase().replace(/_/g, " ") }));
  return (
    <div className="space-y-6">
      <AdminHeader title="Sources" description="Provenance for every reference number: who published it, when, where it came from, and the license terms. Prices without a source can't be imported." />
      <DataTable head={["Source", "Type", "Published", "License", "Observations", "Status"]} minWidth={860} empty={rows.length ? false : "No sources yet."}>
        {rows.map((s) => (
          <tr key={s.id}>
            <td className="px-3 py-2"><div className="font-medium">{s.name}</div><div className="text-xs text-muted-foreground">{s.publisher ?? ""}{s.sourceUrl ? <> · <a href={s.sourceUrl} target="_blank" rel="noreferrer noopener" className="underline">link</a></> : ""}</div></td>
            <td className="px-3 py-2 text-xs">{s.sourceType.toLowerCase().replace(/_/g, " ")}</td>
            <td className="px-3 py-2 text-xs">{s.publicationDate ? date(s.publicationDate) : s.retrievedAt ? `retrieved ${date(s.retrievedAt)}` : "—"}</td>
            <td className="max-w-64 px-3 py-2 text-xs text-muted-foreground">{s.licenseNotes ?? "—"}</td>
            <td className="px-3 py-2 tabular">{s.observations}</td>
            <td className="px-3 py-2">{s.isDemo ? <Pill tone="demo">DEMO</Pill> : <Pill tone={STATUS_TONE[s.verificationStatus]}>{s.verificationStatus}</Pill>}</td>
          </tr>
        ))}
      </DataTable>
      <Panel title="Add a source">
        <ActionForm action={saveSourceAction.bind(null, null)} success="Source added" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <F label="Name" name="name" required className="lg:col-span-2" />
          <S label="Type" name="sourceType" options={types} defaultValue="PUBLIC_DATA" />
          <F label="URL" name="sourceUrl" type="url" placeholder="https://" />
          <F label="Publisher" name="publisher" />
          <F label="Publication date" name="publicationDate" type="date" />
          <F label="Effective date" name="effectiveDate" type="date" />
          <S label="Verification" name="verificationStatus" options={[{ value: "UNVERIFIED", label: "Unverified" }, { value: "VERIFIED", label: "Verified" }]} />
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="isDemo" className="size-4" /> Demo / fictional data</label>
          <div className="space-y-1.5 sm:col-span-2 lg:col-span-3"><Label htmlFor="licenseNotes">License / usage terms</Label><Textarea id="licenseNotes" name="licenseNotes" rows={2} placeholder="e.g. Public domain (BLS OEWS). Do not import proprietary cost books without a license." /></div>
          <div className="space-y-1.5 sm:col-span-2 lg:col-span-3"><Label htmlFor="notes">Notes</Label><Textarea id="notes" name="notes" rows={2} /></div>
          <div><Button type="submit" variant="brand">Add source</Button></div>
        </ActionForm>
      </Panel>
    </div>
  );
}
