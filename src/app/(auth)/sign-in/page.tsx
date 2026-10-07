import type { Metadata } from "next";
import Link from "next/link";
import { SignInForm } from "@/components/auth/auth-forms";
import { isGoogleAuthEnabled, isSupabaseAuthEnabled } from "@/lib/config";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold text-navy">Welcome back</h1>
        <p className="mt-1 text-muted-foreground">Sign in to keep pricing jobs.</p>
      </div>
      {sp.error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">Sign-in with that provider isn&apos;t available right now.</p>}
      <SignInForm next={next} google={isGoogleAuthEnabled()} />
      <p className="text-sm text-muted-foreground">
        New to Industry? <Link href={`/sign-up${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-medium text-navy underline-offset-4 hover:underline">Create a free account</Link>
      </p>
      {!isSupabaseAuthEnabled() && process.env.NODE_ENV !== "production" && (
        <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
          <strong className="text-foreground">Development mode</strong> — local authentication. Demo login: demo@industryestimating.com / demo-password-2026
        </div>
      )}
    </div>
  );
}
