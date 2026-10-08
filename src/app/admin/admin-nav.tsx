"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export const ADMIN_NAV = [
  { href: "/admin", label: "Overview", exact: true },
  { href: "/admin/quality", label: "Data Quality" },
  { href: "/admin/catalog", label: "Catalog Structure" },
  { href: "/admin/assemblies", label: "Assemblies" },
  { href: "/admin/items", label: "Products & Materials" },
  { href: "/admin/labor", label: "Labor" },
  { href: "/admin/equipment", label: "Equipment" },
  { href: "/admin/productivity", label: "Productivity" },
  { href: "/admin/observations", label: "Price Observations" },
  { href: "/admin/contributions", label: "Contributor Network" },
  { href: "/admin/regions", label: "Regions" },
  { href: "/admin/sources", label: "Sources" },
  { href: "/admin/imports", label: "Imports" },
  { href: "/admin/review", label: "Review Queue" },
  { href: "/admin/missing", label: "Missing Items" },
];

export function AdminNav({ counts }: { counts: Record<string, number> }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Industry Data" className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
      <ul className="flex gap-1 lg:flex-col">
        {ADMIN_NAV.map((n) => {
          const active = n.exact ? pathname === n.href : pathname.startsWith(n.href);
          const count = counts[n.href];
          return (
            <li key={n.href} className="shrink-0">
              <Link
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={cn("flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap", active ? "bg-brand text-navy" : "text-white/75 hover:bg-white/10 hover:text-white")}
              >
                {n.label}
                {count ? <span className={cn("rounded-full px-1.5 text-xs tabular", active ? "bg-navy text-white" : "bg-white/15")}>{count}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
