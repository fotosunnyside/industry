import { AppShell } from "@/components/app/app-shell";
import { requireCompany } from "@/lib/auth/context";
import { PLANS } from "@/lib/billing/plans";

export const dynamic = "force-dynamic";

export default async function ShellLayout({ children }: LayoutProps<"/app">) {
  const ctx = await requireCompany();
  return (
    <AppShell
      user={{ name: ctx.user.fullName ?? ctx.user.email, email: ctx.user.email, isPlatformAdmin: ctx.user.isPlatformAdmin }}
      company={{ id: ctx.company.id, name: ctx.company.name, plan: PLANS[ctx.plan].name, role: ctx.role }}
      companies={ctx.companies.map((c) => ({ id: c.id, name: c.name }))}
    >
      {children}
    </AppShell>
  );
}
