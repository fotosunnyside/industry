import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-8 shrink-0", className)}>
      <rect width="32" height="32" rx="7" fill="var(--navy)" />
      <path d="M8 23V9h3.2v14H8Z" fill="var(--brand)" />
      <path d="M14 23V15h3.2v8H14Z" fill="#fff" opacity=".92" />
      <path d="M20 23V12h3.2v11H20Z" fill="#fff" opacity=".7" />
      <path d="M7 25.5h18" stroke="var(--brand)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ href = "/", inverted = false, className }: { href?: string; inverted?: boolean; className?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2.5", className)} aria-label="Industry Estimating home">
      <LogoMark />
      <span className={cn("flex flex-col leading-none font-display", inverted ? "text-white" : "text-navy")}>
        <span className="text-[15px] font-extrabold tracking-[0.18em]">INDUSTRY</span>
        <span className={cn("text-[9.5px] font-semibold tracking-[0.42em]", inverted ? "text-brand" : "text-muted-foreground")}>ESTIMATING</span>
      </span>
    </Link>
  );
}
