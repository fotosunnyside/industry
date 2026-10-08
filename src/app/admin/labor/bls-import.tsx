"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { importBlsWagesAction } from "@/lib/actions/admin";

export function BlsImport() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<string | null>(null);
  return (
    <form
      className="grid gap-3 sm:grid-cols-[1fr_120px_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const res = await importBlsWagesAction(fd);
          if (!res.ok) return void toast.error(res.error);
          setResult(res.data!.summary);
          toast.success("BLS wages imported");
          router.refresh();
        });
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="bls-file">BLS OEWS file (.zip, .xlsx or .csv)</Label>
        <Input id="bls-file" name="file" type="file" accept=".zip,.xlsx,.csv" required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="bls-year">Survey year</Label>
        <Input id="bls-year" name="year" inputMode="numeric" placeholder="auto" />
      </div>
      <Button type="submit" variant="brand" disabled={pending}>{pending ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Import wages</Button>
      {result && <p className="text-sm text-success sm:col-span-3">{result}</p>}
    </form>
  );
}
