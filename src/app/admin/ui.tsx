import Link from "next/link";
import { cn } from "@/lib/utils";

export function AdminHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-2xl font-bold text-navy sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Metric({ label, value, hint, href, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; href?: string; tone?: "warn" | "good" }) {
  const body = (
    <>
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className={cn("font-display text-2xl font-bold text-navy tabular", tone === "warn" && "text-amber-700", tone === "good" && "text-success")}>{value}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </>
  );
  return href ? (
    <Link href={href} className="rounded-2xl border bg-white p-4 hover:shadow-md">{body}</Link>
  ) : (
    <div className="rounded-2xl border bg-white p-4">{body}</div>
  );
}

export function Panel({ title, description, actions, children, className }: { title?: string; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-2xl border bg-white p-4 sm:p-5", className)}>
      {(title || actions) && (
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="font-display text-base font-bold text-navy">{title}</h2>}
            {description && <p className="text-xs text-muted-foreground">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function DataTable({ head, children, minWidth = 640, empty }: { head: React.ReactNode[]; children: React.ReactNode; minWidth?: number; empty?: string | false }) {
  return (
    <div tabIndex={0} className="overflow-x-auto rounded-xl border bg-white">
      <table className="w-full text-sm" style={{ minWidth }}>
        <thead className="bg-steel/60 text-left text-xs text-muted-foreground uppercase">
          <tr>{head.map((h, i) => <th key={i} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y">{children}</tbody>
      </table>
      {empty && <div className="p-6 text-center text-sm text-muted-foreground">{empty}</div>}
    </div>
  );
}

export function Pill({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "good" | "warn" | "bad" | "info" | "demo" }) {
  const tones = {
    neutral: "bg-steel text-navy",
    good: "bg-success/15 text-success",
    warn: "bg-amber-100 text-amber-800",
    bad: "bg-red-100 text-red-800",
    info: "bg-blue-100 text-blue-800",
    demo: "bg-demo/15 text-demo",
  };
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap", tones[tone])}>{children}</span>;
}

export const STATUS_TONE: Record<string, "neutral" | "good" | "warn" | "bad" | "info"> = {
  DRAFT: "neutral",
  IN_REVIEW: "warn",
  VERIFIED: "info",
  PUBLISHED: "good",
  DEPRECATED: "bad",
  ACTIVE: "good",
  PENDING: "warn",
  APPROVED: "good",
  MERGED: "info",
  REJECTED: "bad",
  UNVERIFIED: "neutral",
  OPEN: "warn",
  PLANNED: "info",
  ADDED: "good",
  DISMISSED: "neutral",
  IMPORTED: "good",
  FAILED: "bad",
};

export function Pager({ page, hasMore, href }: { page: number; hasMore: boolean; href: (p: number) => string }) {
  return (
    <div className="mt-3 flex justify-between text-sm">
      {page > 1 ? <Link href={href(page - 1)} className="underline">← Previous</Link> : <span />}
      {hasMore && <Link href={href(page + 1)} className="underline">Next →</Link>}
    </div>
  );
}

export function qs(base: string, params: Record<string, string | number | null | undefined>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== "") s.set(k, String(v));
  const q = s.toString();
  return q ? `${base}?${q}` : base;
}
