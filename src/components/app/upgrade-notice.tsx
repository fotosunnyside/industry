import Link from "next/link";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";

export function UpgradeNotice({ feature, plan = "Pro", plural, children }: { feature: string; plan?: string; plural?: boolean; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-brand/50 bg-brand/10 p-5 sm:flex-row sm:items-center">
      <div className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-navy">
        <Lock className="size-5" />
      </div>
      <div className="flex-1">
        <div className="font-semibold text-navy">{feature} {plural ? "are" : "is"} included in {plan}</div>
        <p className="text-sm text-muted-foreground">{children ?? "Upgrade your plan to unlock it. Your data stays exactly where it is."}</p>
      </div>
      <Button asChild variant="brand">
        <Link href="/app/settings/subscription">See plans</Link>
      </Button>
    </div>
  );
}
