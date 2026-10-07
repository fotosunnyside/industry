import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { getCompanyContext, requireUser } from "@/lib/auth/context";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Set up your company" };
export const dynamic = "force-dynamic";

export default async function OnboardingPage({ searchParams }: PageProps<"/app/onboarding">) {
  const user = await requireUser();
  const ctx = await getCompanyContext();
  const sp = await searchParams;
  if (ctx?.company.onboardingCompletedAt && sp.edit !== "1") redirect("/app");
  return (
    <div className="min-h-dvh bg-steel/50">
      <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
        <Logo href="/" />
        <div className="mt-8 rounded-2xl border bg-white p-5 shadow-sm sm:p-8">
          <h1 className="font-display text-2xl font-extrabold text-navy sm:text-3xl">Let&apos;s set up your company</h1>
          <p className="mt-1 text-muted-foreground">Two quick steps. You can change everything later in Settings.</p>
          <div className="mt-6">
            <OnboardingForm
              defaults={{
                fullName: user.fullName ?? "",
                companyName: ctx?.company.name ?? "",
                plan: typeof sp.plan === "string" ? sp.plan : undefined,
                next: typeof sp.next === "string" ? sp.next : undefined,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
