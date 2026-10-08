"use client";

import { useEffect } from "react";
import { sendClientError } from "@/lib/client-error";

/** Last-resort boundary when the root layout itself fails. Must render its own <html> and <body>. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    sendClientError(error);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#f5f7fa", color: "#1b2540", display: "grid", placeItems: "center", minHeight: "100dvh", margin: 0, padding: 16 }}>
        <main style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontSize: 24 }}>Something went wrong</h1>
          <p style={{ color: "#5b6478" }}>We&apos;ve been notified. Please try again.{error.digest ? ` Code: ${error.digest}` : ""}</p>
          <button onClick={reset} style={{ marginTop: 12, padding: "10px 18px", borderRadius: 8, border: 0, background: "#f5b700", color: "#1b2540", fontWeight: 600, cursor: "pointer" }}>Try again</button>
        </main>
      </body>
    </html>
  );
}
