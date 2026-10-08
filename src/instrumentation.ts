import type { Instrumentation } from "next";

/** Reports server errors (pages, route handlers, server actions, proxy). */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME === "edge") return;
  const { reportError } = await import("@/lib/error-report");
  const e = err instanceof Error ? err : new Error(String(err));
  await reportError({
    source: "server",
    message: e.message,
    name: e.name,
    stack: e.stack,
    digest: typeof err === "object" && err !== null && "digest" in err ? String((err as { digest: unknown }).digest) : undefined,
    path: request.path,
    method: request.method,
    routeType: context.routeType,
    routePath: context.routePath,
  });
};
