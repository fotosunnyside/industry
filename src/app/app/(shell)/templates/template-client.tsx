"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deleteTemplateAction } from "@/lib/actions/estimates";

export function DeleteTemplateButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" size="icon" aria-label="Delete template" disabled={pending} onClick={() => confirm("Delete this template?") && start(async () => { const r = await deleteTemplateAction(id); if (!r.ok) toast.error(r.error); else router.refresh(); })}>
      <Trash2 />
    </Button>
  );
}
