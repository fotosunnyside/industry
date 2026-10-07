"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { acceptInvitationAction } from "@/lib/actions/company";

export function AcceptInvite({ token }: { token: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="brand"
      size="lg"
      className="w-full"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await acceptInvitationAction(token);
          if (!res.ok) toast.error(res.error);
          else {
            toast.success("Welcome to the team");
            router.push("/app");
          }
        })
      }
    >
      {pending && <Loader2 className="size-4 animate-spin" />} Accept invitation
    </Button>
  );
}
