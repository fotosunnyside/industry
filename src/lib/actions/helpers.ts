import "server-only";
import { ZodError } from "zod";
import { AuthorizationError } from "@/lib/auth/context";

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

/** Normalizes errors from server actions into a user-facing result (never leaks internals). */
export async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (e) {
    // Let Next.js redirects/notFound propagate.
    if (e && typeof e === "object" && "digest" in e && typeof (e as { digest: unknown }).digest === "string" && (e as { digest: string }).digest.startsWith("NEXT_")) throw e;
    if (e instanceof AuthorizationError) return { ok: false, error: e.message };
    if (e instanceof ZodError) return { ok: false, error: e.issues[0]?.message ?? "Invalid input" };
    if (e instanceof UserError) return { ok: false, error: e.message };
    const pgCode = (e as { code?: string })?.code;
    if (pgCode === "42501") return { ok: false, error: "You don't have permission to do that." };
    if (pgCode === "23505") return { ok: false, error: "That already exists." };
    if (pgCode === "23514" || pgCode === "22P02") return { ok: false, error: "Some values are out of range or invalid." };
    console.error("[action error]", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/** An error whose message is safe to show to the user. */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}
