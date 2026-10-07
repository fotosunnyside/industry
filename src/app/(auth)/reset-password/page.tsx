import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const sp = await searchParams;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold text-navy">Choose a new password</h1>
        <p className="mt-1 text-muted-foreground">You&apos;ll be signed in afterward.</p>
      </div>
      <ResetPasswordForm token={typeof sp.token === "string" ? sp.token : undefined} />
    </div>
  );
}
