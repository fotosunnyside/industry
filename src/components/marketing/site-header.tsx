"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { DisplaySettings } from "@/components/a11y/display-settings";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/product", label: "Product" },
  { href: "/cost-data", label: "Cost Data" },
  { href: "/templates", label: "Templates" },
  { href: "/pricing", label: "Pricing" },
  { href: "/resources", label: "Resources" },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-white/85 backdrop-blur supports-[backdrop-filter]:bg-white/70">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-md px-3 py-2 text-sm font-medium text-foreground/80 transition-colors hover:bg-muted hover:text-foreground">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <Button asChild variant="ghost">
            <Link href="/sign-in">Sign In</Link>
          </Button>
          <Button asChild variant="brand">
            <Link href="/sign-up">Try Free</Link>
          </Button>
        </div>
        <button
          className="inline-flex size-10 items-center justify-center rounded-lg hover:bg-muted lg:hidden"
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      <div className={cn("border-t bg-white lg:hidden", open ? "block" : "hidden")}>
        <nav className="mx-auto flex max-w-7xl flex-col px-4 py-3" aria-label="Mobile">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="rounded-md px-3 py-3 text-base font-medium hover:bg-muted">
              {n.label}
            </Link>
          ))}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button asChild variant="outline" size="lg">
              <Link href="/sign-in">Sign In</Link>
            </Button>
            <Button asChild variant="brand" size="lg">
              <Link href="/sign-up">Try Free</Link>
            </Button>
          </div>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t bg-navy text-white/80">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-3">
          <Logo inverted />
          <p className="text-sm text-white/60">Construction estimating, simplified. Tell us what you&apos;re building. We&apos;ll help you price the job.</p>
        </div>
        {[
          { title: "Product", links: [["/product", "How it works"], ["/cost-data", "Industry Cost Catalog"], ["/templates", "Templates"], ["/pricing", "Pricing"]] },
          { title: "Resources", links: [["/resources", "Estimating guides"], ["/resources#markup-vs-margin", "Markup vs. margin"], ["/resources#data", "Where our data comes from"]] },
          { title: "Account", links: [["/sign-in", "Sign in"], ["/sign-up", "Start free"], ["/forgot-password", "Reset password"]] },
          { title: "Legal", links: [["/terms", "Terms of Service"], ["/privacy", "Privacy Policy"], ["/accessibility", "Accessibility"]] },
        ].map((col) => (
          <div key={col.title}>
            <div className="mb-3 text-xs font-semibold tracking-widest text-brand uppercase">{col.title}</div>
            <ul className="space-y-2 text-sm">
              {col.links.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className="hover:text-white">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs text-white/50 sm:flex-row sm:justify-between sm:px-6">
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>© {new Date().getFullYear()} Industry Estimating. All rights reserved.</span>
            <DisplaySettings variant="link" />
          </span>
          <span>Industry builds its own cost dataset. We do not reproduce proprietary third-party pricing databases.</span>
        </div>
      </div>
    </footer>
  );
}
