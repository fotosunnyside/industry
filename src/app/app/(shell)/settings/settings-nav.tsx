"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { SETTINGS_TABS } from "./tabs";

export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings" className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
      <ul className="flex gap-1 lg:flex-col">
        {SETTINGS_TABS.map((t) => {
          const href = `/app/settings/${t.key}`;
          const active = pathname === href;
          return (
            <li key={t.key} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn("block rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap", active ? "bg-navy text-white" : "text-muted-foreground hover:bg-steel hover:text-navy")}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
