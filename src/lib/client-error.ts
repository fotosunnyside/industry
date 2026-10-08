/** Sends a browser error to /api/client-errors (best effort). */
export function sendClientError(error: Error & { digest?: string }) {
  try {
    const body = JSON.stringify({ message: error.message || "Unknown error", name: error.name, stack: error.stack, digest: error.digest, path: window.location.pathname });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/client-errors", new Blob([body], { type: "application/json" }));
    else void fetch("/api/client-errors", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true });
  } catch {
    /* ignore */
  }
}
