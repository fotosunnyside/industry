"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { sendClientError } from "@/lib/client-error";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    sendClientError(error);
  }, [error]);
  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="font-display text-2xl font-bold text-navy">Something went wrong</h1>
      <p className="text-sm text-muted-foreground">
        We&apos;ve been notified. Try again, and if it keeps happening, email support@industryestimating.com{error.digest ? ` with code ${error.digest}` : ""}.
      </p>
      <div className="flex gap-2">
        <Button variant="brand" onClick={reset}>Try again</Button>
        <Button asChild variant="outline"><Link href="/app">Go to dashboard</Link></Button>
      </div>
    </main>
  );
}
