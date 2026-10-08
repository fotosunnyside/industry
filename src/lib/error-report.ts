import "server-only";
import { randomUUID } from "node:crypto";

/**
 * Error reporting. Every error is logged as one JSON line (picked up by Vercel / any
 * log drain). When SENTRY_DSN is set, it is also sent to Sentry through its HTTP
 * envelope API. Request headers and cookies are never sent, query strings are
 * dropped, and customer proposal tokens are redacted from paths.
 */
export interface ErrorReport {
  message: string;
  name?: string;
  stack?: string;
  digest?: string;
  path?: string;
  method?: string;
  source: "server" | "client";
  routeType?: string;
  routePath?: string;
}

export function redactPath(path: string | undefined): string | undefined {
  if (!path) return path;
  return path.split("?")[0].replace(/\/proposal\/[^/]+/, "/proposal/[token]").replace(/([?&]token=)[^&]+/, "$1[redacted]");
}

function parseDsn(dsn: string): { endpoint: string; key: string } | null {
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\//, "");
    if (!u.username || !projectId) return null;
    return { endpoint: `${u.protocol}//${u.host}/api/${projectId}/envelope/`, key: u.username };
  } catch {
    return null;
  }
}

export async function reportError(r: ErrorReport): Promise<void> {
  const report = { ...r, path: redactPath(r.path), message: r.message.slice(0, 2000), stack: r.stack?.slice(0, 8000) };
  console.error(JSON.stringify({ level: "error", at: new Date().toISOString(), ...report }));
  const dsn = process.env.SENTRY_DSN ? parseDsn(process.env.SENTRY_DSN) : null;
  if (!dsn) return;
  const eventId = randomUUID().replace(/-/g, "");
  const event = {
    event_id: eventId,
    timestamp: Date.now() / 1000,
    platform: "javascript",
    level: "error",
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
    release: process.env.VERCEL_GIT_COMMIT_SHA,
    exception: { values: [{ type: report.name ?? "Error", value: report.message }] },
    request: report.path ? { url: report.path, method: report.method } : undefined,
    tags: { source: report.source, routeType: report.routeType, digest: report.digest },
    extra: { stack: report.stack, routePath: report.routePath },
  };
  const body = [JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString() }), JSON.stringify({ type: "event" }), JSON.stringify(event)].join("\n");
  try {
    await fetch(dsn.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${dsn.key}, sentry_client=industry-estimating/1.0` },
      body,
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Reporting must never break the request.
  }
}
