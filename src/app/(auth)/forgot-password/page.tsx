import type { Metadata } from "next";
import Link from "next/link";
import { ForgotPasswordForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold text-navy">Reset your password</h1>
        <p className="mt-1 text-muted-foreground">We&apos;ll email you a secure link.</p>
      </div>
      <ForgotPasswordForm />
      <Link href="/sign-in" className="text-sm text-muted-foreground hover:text-foreground">← Back to sign in</Link>
    </div>
  );
}
