import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { date } from "@/lib/format";
import { AdminHeader, Pill, STATUS_TONE, qs } from "../ui";
import { ReviewItem } from "./review-item";

export const metadata = { title: "Review Queue" };

export default async function ReviewPage({ searchParams }: PageProps<"/admin/review">) {
  const user = await requirePlatformAdmin();
  const sp = await searchParams;
  const status = ["PENDING", "APPROVED", "REJECTED", "MERGED"].includes(String(sp.status)) ? String(sp.status) : "PENDING";
  const d = await withTenant(user.id, async (tx) => ({
    items: await tx<{ id: string; itemType: string; status: string; payload: { target?: string; values?: Record<string, unknown>; row?: number; assemblyId?: string; name?: string }; issues: string[]; suggestedMatchId: string | null; matchName: string | null; matchScore: number | null; fileName: string | null; createdAt: Date; resolutionNotes: string | null }[]>`
      select q.id, q.item_type, q.status, q.payload, q.issues, q.suggested_match_id, i.name as match_name, q.match_score, d.file_name, q.created_at, q.resolution_notes
      from catalog_review_queue q left join cost_items i on i.id = q.suggested_match_id left join data_imports d on d.id = q.import_id
      where q.status = ${status} order by q.created_at desc limit 100`,
    assembliesInReview: await tx<{ id: string; code: string; name: string; version: number; updatedAt: Date }[]>`
      select id, code, name, version, updated_at from assemblies where company_id is null and status = 'IN_REVIEW' order by updated_at`,
    roles: await tx<{ id: string; name: string }[]>`select id, name from labor_roles where company_id is null order by name`,
  }));
  return (
    <div className="space-y-6">
      <AdminHeader title="Review Queue" description="Uncertain data never goes live automatically. Approve, merge into an existing item (adds an alias), or reject each row." />
      <div className="flex flex-wrap gap-2 text-sm">
        {["PENDING", "APPROVED", "MERGED", "REJECTED"].map((s) => <Link key={s} href={qs("/admin/review", { status: s })} className={`rounded-full border px-3 py-1 ${status === s ? "bg-navy text-white" : "bg-white"}`}>{s.toLowerCase()}</Link>)}
      </div>
      {status === "PENDING" && d.assembliesInReview.length > 0 && (
        <section className="rounded-2xl border bg-white p-4">
          <h2 className="mb-2 font-display text-base font-bold text-navy">Assemblies waiting for review</h2>
          <ul className="divide-y text-sm">
            {d.assembliesInReview.map((a) => (
              <li key={a.id} className="flex items-center justify-between py-2">
                <Link href={`/admin/assemblies/${a.id}`} className="font-medium text-navy hover:underline">{a.name} <span className="text-xs font-normal text-muted-foreground">{a.code} · v{a.version}</span></Link>
                <span className="text-xs text-muted-foreground">submitted {date(a.updatedAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {d.items.length === 0 ? (
        <p className="rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-muted-foreground">Nothing {status.toLowerCase()} in the queue.</p>
      ) : (
        <div className="space-y-3">
          {d.items.map((i) => (
            <article key={i.id} className="rounded-2xl border bg-white p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Pill tone={STATUS_TONE[i.status]}>{i.status}</Pill>
                <span className="font-semibold text-navy">{i.itemType.replace(/_/g, " ").toLowerCase()}</span>
                {i.payload.target && <span>· {i.payload.target.replace(/_/g, " ").toLowerCase()}</span>}
                {i.fileName && <span>· {i.fileName}{i.payload.row ? ` row ${i.payload.row}` : ""}</span>}
                <span>· {date(i.createdAt)}</span>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
                {Object.entries(i.payload.values ?? {}).filter(([, v]) => v !== null && v !== "").map(([k, v]) => (
                  <div key={k} className="min-w-0"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="truncate font-medium">{String(v)}</dd></div>
                ))}
              </dl>
              {i.issues.length > 0 && <ul className="mt-2 list-inside list-disc text-sm text-amber-800">{i.issues.map((x) => <li key={x}>{x}</li>)}</ul>}
              {i.resolutionNotes && <p className="mt-2 text-sm text-muted-foreground">Notes: {i.resolutionNotes}</p>}
              {i.status === "PENDING" && (
                <ReviewItem id={i.id} target={i.payload.target ?? null} suggested={i.suggestedMatchId ? { id: i.suggestedMatchId, name: i.matchName ?? "", score: i.matchScore } : null} roles={d.roles} />
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
