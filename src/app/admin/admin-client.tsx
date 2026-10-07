"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

type Result = { ok: boolean; error?: string };

/** Runs a bound server action and refreshes. */
export function ActionButton({ action, children, success = "Saved", confirmText, variant = "outline", size = "sm", className }: { action: () => Promise<Result>; children: React.ReactNode; success?: string; confirmText?: string; variant?: "outline" | "brand" | "ghost" | "destructive" | "default"; size?: "sm" | "default"; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      disabled={pending}
      onClick={() => {
        if (confirmText && !confirm(confirmText)) return;
        start(async () => {
          const res = await action();
          if (!res.ok) toast.error(res.error ?? "Something went wrong.");
          else {
            toast.success(success);
            router.refresh();
          }
        });
      }}
    >
      {pending && <Loader2 className="size-3.5 animate-spin" />}
      {children}
    </Button>
  );
}

/** A form bound to a server action taking FormData; resets on success. */
export function ActionForm({ action, children, success = "Saved", className }: { action: (fd: FormData) => Promise<Result>; children: React.ReactNode; success?: string; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <form
      className={className}
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        start(async () => {
          const res = await action(fd);
          if (!res.ok) toast.error(res.error ?? "Something went wrong.");
          else {
            toast.success(success);
            form.reset();
            router.refresh();
          }
        });
      }}
    >
      <fieldset disabled={pending} className="contents">{children}</fieldset>
    </form>
  );
}
