import { cn } from "@/lib/utils";

const STYLES: Record<string, string> = {
  DRAFT: "bg-muted text-muted-foreground",
  READY: "bg-sky-100 text-sky-800",
  SENT: "bg-indigo-100 text-indigo-800",
  VIEWED: "bg-violet-100 text-violet-800",
  ACCEPTED: "bg-emerald-100 text-emerald-800",
  WON: "bg-emerald-100 text-emerald-800",
  DECLINED: "bg-rose-100 text-rose-800",
  LOST: "bg-rose-100 text-rose-800",
  EXPIRED: "bg-amber-100 text-amber-800",
  LEAD: "bg-slate-100 text-slate-700",
  ESTIMATING: "bg-amber-100 text-amber-800",
  ESTIMATE_READY: "bg-sky-100 text-sky-800",
  PROPOSAL_SENT: "bg-indigo-100 text-indigo-800",
  SCHEDULED: "bg-cyan-100 text-cyan-800",
  IN_PROGRESS: "bg-blue-100 text-blue-800",
  COMPLETED: "bg-emerald-100 text-emerald-800",
  PUBLISHED: "bg-emerald-100 text-emerald-800",
  VERIFIED: "bg-sky-100 text-sky-800",
  IN_REVIEW: "bg-amber-100 text-amber-800",
  DEPRECATED: "bg-rose-100 text-rose-800",
  ACTIVE: "bg-emerald-100 text-emerald-800",
  PENDING: "bg-amber-100 text-amber-800",
  APPROVED: "bg-emerald-100 text-emerald-800",
  REJECTED: "bg-rose-100 text-rose-800",
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold whitespace-nowrap", STYLES[status] ?? "bg-muted text-muted-foreground", className)}>
      {status.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}
    </span>
  );
}

export function DemoBadge({ className }: { className?: string }) {
  return <span className={cn("inline-flex h-5 items-center rounded px-1.5 text-[10px] font-bold tracking-wide text-demo ring-1 ring-demo/30 bg-demo/10", className)}>DEMO DATA</span>;
}

export function ConfidenceBadge({ level }: { level?: string | null }) {
  const map: Record<string, string> = {
    HIGH: "bg-emerald-100 text-emerald-800",
    MEDIUM: "bg-sky-100 text-sky-800",
    LIMITED: "bg-amber-100 text-amber-800",
    INSUFFICIENT_DATA: "bg-muted text-muted-foreground",
  };
  const label: Record<string, string> = { HIGH: "High", MEDIUM: "Medium", LIMITED: "Limited", INSUFFICIENT_DATA: "Insufficient data" };
  const l = level ?? "INSUFFICIENT_DATA";
  return <span className={cn("inline-flex h-5 items-center rounded-full px-2 text-[11px] font-semibold", map[l])}>{label[l] ?? l}</span>;
}
