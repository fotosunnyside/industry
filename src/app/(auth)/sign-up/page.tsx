import type { Metadata } from "next";
import Link from "next/link";
import { SignUpForm } from "@/components/auth/auth-forms";
import { isGoogleAuthEnabled } from "@/lib/config";

export const metadata: Metadata = { title: "Create your account" };

export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold text-navy">Start estimating free</h1>
        <p className="mt-1 text-muted-foreground">3 estimates a month free. No credit card.</p>
      </div>
      <SignUpForm next={next} google={isGoogleAuthEnabled()} plan={typeof sp.plan === "string" ? sp.plan : undefined} />
      <p className="text-sm text-muted-foreground">
        Already have an account? <Link href={`/sign-in${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-medium text-navy underline-offset-4 hover:underline">Sign in</Link>
      </p>
    </div>
  );
}
