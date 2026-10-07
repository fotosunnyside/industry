"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ClientForm } from "./client-form";

export function NewClientButton() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <Button variant="brand" onClick={() => setOpen(true)}><Plus /> New client</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>New client</DialogTitle><DialogDescription>Add a homeowner, business or property manager.</DialogDescription></DialogHeader>
          <ClientForm clientId={null} onDone={(id) => { setOpen(false); router.push(`/app/clients/${id}`); }} />
        </DialogContent>
      </Dialog>
    </>
  );
}
