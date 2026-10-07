"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveClientAction } from "@/lib/actions/projects";

export interface ClientValues {
  firstName?: string | null;
  lastName?: string | null;
  companyName?: string | null;
  email?: string | null;
  phone?: string | null;
  projectAddress?: string | null;
  billingAddress?: string | null;
  notes?: string | null;
}

export function ClientForm({ clientId, initial, onDone, disabled }: { clientId: string | null; initial?: ClientValues; onDone?: (id: string) => void; disabled?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <form
      action={(fd) =>
        start(async () => {
          const res = await saveClientAction(clientId, fd);
          if (!res.ok) toast.error(res.error);
          else {
            toast.success(clientId ? "Client saved" : "Client added");
            if (onDone) onDone(res.data!.id);
            else router.refresh();
          }
        })
      }
      className="grid gap-3 sm:grid-cols-2"
    >
      {(
        [
          ["firstName", "First Name"],
          ["lastName", "Last Name"],
          ["companyName", "Company"],
          ["email", "Email"],
          ["phone", "Phone"],
        ] as const
      ).map(([k, l]) => (
        <div key={k} className="space-y-1.5">
          <Label htmlFor={k}>{l}</Label>
          <Input id={k} name={k} type={k === "email" ? "email" : k === "phone" ? "tel" : "text"} defaultValue={initial?.[k] ?? ""} disabled={disabled} />
        </div>
      ))}
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="projectAddress">Project Address</Label><Input id="projectAddress" name="projectAddress" defaultValue={initial?.projectAddress ?? ""} disabled={disabled} /></div>
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="billingAddress">Billing Address</Label><Input id="billingAddress" name="billingAddress" defaultValue={initial?.billingAddress ?? ""} disabled={disabled} /></div>
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="notes">Notes</Label><Textarea id="notes" name="notes" rows={3} defaultValue={initial?.notes ?? ""} disabled={disabled} /></div>
      {!disabled && (
        <Button type="submit" variant="brand" className="sm:col-span-2" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} {clientId ? "Save client" : "Add client"}
        </Button>
      )}
    </form>
  );
}
