"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BarChart3,
  BookOpen,
  Building2,
  ChevronsUpDown,
  ClipboardList,
  Database,
  FileSignature,
  FolderKanban,
  Gauge,
  HelpCircle,
  LayoutTemplate,
  LogOut,
  Menu,
  Plus,
  Receipt,
  Search,
  Settings,
  Shapes,
  TrendingUp,
  Users,
} from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/lib/actions/auth";
import { switchCompanyAction } from "@/lib/actions/company";
import { CommandPalette, useCommandPalette } from "./command-palette";
import { DisplaySettings } from "@/components/a11y/display-settings";

export const APP_NAV = [
  { href: "/app", label: "Dashboard", icon: Gauge, exact: true },
  { href: "/app/new", label: "New Estimate", icon: Plus },
  { href: "/app/projects", label: "Projects", icon: FolderKanban },
  { href: "/app/clients", label: "Clients", icon: Users },
  { href: "/app/catalog", label: "Cost Catalog", icon: BookOpen },
  { href: "/app/invoices", label: "Invoices", icon: Receipt },
  { href: "/app/assemblies", label: "Assemblies", icon: Shapes },
  { href: "/app/templates", label: "Templates", icon: LayoutTemplate },
  { href: "/app/price-intelligence", label: "Price Intelligence", icon: TrendingUp },
  { href: "/app/proposals", label: "Proposals", icon: FileSignature },
  { href: "/app/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/app/company", label: "Company", icon: Building2 },
  { href: "/app/settings", label: "Settings", icon: Settings },
  { href: "/app/help", label: "Help", icon: HelpCircle },
];

export interface ShellProps {
  user: { name: string; email: string; isPlatformAdmin: boolean };
  company: { id: string; name: string; plan: string; role: string } | null;
  companies: { id: string; name: string }[];
  children: React.ReactNode;
}

function isActive(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

function NavLinks({ onNavigate, isAdmin }: { onNavigate?: () => void; isAdmin: boolean }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-0.5" aria-label="App">
      {APP_NAV.map((item) => {
        const active = isActive(pathname, item.href, item.exact);
        const isNew = item.href === "/app/new";
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              isNew
                ? "mb-2 bg-sidebar-primary text-sidebar-primary-foreground hover:bg-[color-mix(in_oklch,var(--brand),black_6%)]"
                : active
                  ? "bg-sidebar-accent text-white"
                  : "text-sidebar-foreground/75 hover:bg-sidebar-accent/70 hover:text-white",
            )}
          >
            <item.icon className="size-4" />
            {isNew ? "NEW ESTIMATE" : item.label}
          </Link>
        );
      })}
      {isAdmin && (
        <Link
          href="/admin"
          onClick={onNavigate}
          className="mt-3 flex items-center gap-3 rounded-lg border border-sidebar-border px-3 py-2 text-sm font-medium text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-white"
        >
          <Database className="size-4" /> Industry Data
        </Link>
      )}
    </nav>
  );
}

function AccountMenu({ user, company, companies, compact }: Omit<ShellProps, "children"> & { compact?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className={cn("flex w-full items-center gap-2.5 rounded-lg p-2 text-left hover:bg-sidebar-accent", compact && "w-auto")}>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-brand-foreground">
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          {!compact && (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-white">{user.name}</span>
              <span className="block truncate text-xs text-sidebar-foreground/60">{company?.name ?? "No company"}</span>
            </span>
          )}
          {!compact && <ChevronsUpDown className="size-4 text-sidebar-foreground/50" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>
          <div className="truncate">{user.email}</div>
          {company && <div className="text-xs font-normal text-muted-foreground">{company.role.toLowerCase()} · {company.plan} plan</div>}
        </DropdownMenuLabel>
        {companies.length > 1 && (
          <>
            <DropdownMenuSeparator />
            {companies.map((c) => (
              <DropdownMenuItem key={c.id} onSelect={() => switchCompanyAction(c.id)}>
                <Building2 /> {c.name}
              </DropdownMenuItem>
            ))}
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/app/settings/profile"><Settings /> Profile & settings</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/app/settings/subscription"><ClipboardList /> Subscription</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => signOutAction()}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const MOBILE_TABS = [
  { href: "/app", label: "Home", icon: Gauge, exact: true },
  { href: "/app/projects", label: "Projects", icon: FolderKanban },
  { href: "/app/new", label: "New", icon: Plus },
  { href: "/app/catalog", label: "Catalog", icon: BookOpen },
];

export function AppShell({ user, company, companies, children }: ShellProps) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const palette = useCommandPalette();

  return (
    <div className="min-h-dvh bg-steel/40 lg:pl-64">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-sidebar px-3 py-4 lg:flex">
        <div className="px-2">
          <Logo href="/app" inverted />
        </div>
        <button
          onClick={() => palette.setOpen(true)}
          className="mx-1 mt-5 mb-4 flex items-center gap-2 rounded-lg border border-sidebar-border bg-sidebar-accent/50 px-3 py-2 text-sm text-sidebar-foreground/60 hover:text-white"
        >
          <Search className="size-4" aria-hidden /> Search…
          <kbd className="ml-auto rounded border border-sidebar-border px-1.5 text-[10px]">⌘K</kbd>
        </button>
        <div className="flex-1 overflow-y-auto px-1">
          <NavLinks isAdmin={user.isPlatformAdmin} />
        </div>
        <div className="mt-3 border-t border-sidebar-border pt-3">
          <DisplaySettings variant="sidebar" className="mb-1" />
          <AccountMenu user={user} company={company} companies={companies} />
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-white/95 px-3 backdrop-blur lg:hidden">
        <Link href="/app" className="flex items-center gap-2" aria-label="Dashboard">
          <LogoMark className="size-7" />
          <span className="font-display text-sm font-extrabold tracking-[0.16em] text-navy">INDUSTRY</span>
        </Link>
        <div className="flex items-center gap-1">
          <DisplaySettings />
          <Button variant="ghost" size="icon" onClick={() => palette.setOpen(true)} aria-label="Search">
            <Search />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setMoreOpen(true)} aria-label="Menu">
            <Menu />
          </Button>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="pb-24 lg:pb-0">{children}</main>

      {/* Mobile bottom navigation */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t bg-white lg:hidden" aria-label="Primary">
        <div className="grid grid-cols-5">
          {MOBILE_TABS.map((t) => {
            const active = isActive(pathname, t.href, t.exact);
            if (t.href === "/app/new")
              return (
                <Link key={t.href} href={t.href} className="flex flex-col items-center justify-center py-1.5" aria-label="New estimate">
                  <span className="-mt-5 flex size-12 items-center justify-center rounded-full bg-brand text-brand-foreground shadow-lg ring-4 ring-white">
                    <Plus className="size-6" />
                  </span>
                  <span className="mt-0.5 text-[10px] font-semibold">New</span>
                </Link>
              );
            return (
              <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined} className={cn("flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium", active ? "text-navy" : "text-muted-foreground")}>
                <t.icon className={cn("size-5", active && "text-navy")} />
                {t.label}
              </Link>
            );
          })}
          <button onClick={() => setMoreOpen(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground">
            <Menu className="size-5" /> More
          </button>
        </div>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="right" className="w-[85vw] max-w-sm bg-sidebar p-0 text-sidebar-foreground">
          <SheetHeader className="border-b border-sidebar-border p-4">
            <SheetTitle className="text-left">
              <Logo href="/app" inverted />
            </SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto p-3">
            <NavLinks onNavigate={() => setMoreOpen(false)} isAdmin={user.isPlatformAdmin} />
          </div>
          <div className="border-t border-sidebar-border p-3">
            <AccountMenu user={user} company={company} companies={companies} />
          </div>
        </SheetContent>
      </Sheet>

      <CommandPalette open={palette.open} onOpenChange={palette.setOpen} />
    </div>
  );
}
