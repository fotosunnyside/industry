import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { TARGET_FIELDS } from "@/lib/imports";
import { date } from "@/lib/format";
import { AdminHeader, DataTable, Panel, Pill, STATUS_TONE } from "../ui";
import { ImportWizard } from "./import-wizard";

export const metadata = { title: "Imports" };

export default async function ImportsPage() {
  const user = await requirePlatformAdmin();
  const d = await withTenant(user.id, async (tx) => ({
    sources: await tx<{ id: string; name: string; sourceType: string; isDemo: boolean }[]>`select id, name, source_type, is_demo from pricing_sources where company_id is null order by is_demo, name`,
    imports: await tx<{ id: string; fileName: string; format: string; target: string; status: string; totalRows: number; validRows: number; importedRows: number; reviewRows: number; source: string | null; createdAt: Date }[]>`
      select i.id, i.file_name, i.format, i.target, i.status, i.total_rows, i.valid_rows, i.imported_rows, i.review_rows, s.name as source, i.created_at
      from data_imports i left join pricing_sources s on s.id = i.source_id order by i.created_at desc limit 30`,
  }));
  return (
    <div className="space-y-6">
      <AdminHeader title="Imports" description="Upload CSV, JSON or XLSX → map columns → validate and preview → import. Clean rows import immediately, uncertain rows go to the Review Queue, invalid rows are skipped and reported. Nothing is guessed." />
      <ImportWizard sources={d.sources} fields={TARGET_FIELDS} />
      <Panel title="Import history">
        <DataTable head={["File", "Target", "Source", "Rows", "Imported", "To review", "Status", "Date"]} minWidth={860} empty={d.imports.length ? false : "No imports yet."}>
          {d.imports.map((i) => (
            <tr key={i.id}>
              <td className="max-w-56 truncate px-3 py-2">{i.fileName} <span className="text-xs text-muted-foreground">{i.format}</span></td>
              <td className="px-3 py-2 text-xs">{i.target.replace(/_/g, " ").toLowerCase()}</td>
              <td className="px-3 py-2 text-xs">{i.source ?? "—"}</td>
              <td className="px-3 py-2 tabular">{i.totalRows}</td>
              <td className="px-3 py-2 tabular">{i.importedRows}</td>
              <td className="px-3 py-2 tabular">{i.reviewRows}</td>
              <td className="px-3 py-2"><Pill tone={STATUS_TONE[i.status]}>{i.status}</Pill></td>
              <td className="px-3 py-2 text-xs whitespace-nowrap">{date(i.createdAt)}</td>
            </tr>
          ))}
        </DataTable>
      </Panel>
    </div>
  );
}
