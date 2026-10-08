import "server-only";
import { withService } from "@/lib/db";

/**
 * Fixed-window rate limiter shared by every server instance (stored in Postgres),
 * protecting sign-in, sign-up, password reset and public proposal actions.
 * Keys are hashed so IPs and emails aren't stored in plain text.
 */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<{ ok: boolean; retryAfterMs: number }> {
  const { createHash } = await import("node:crypto");
  const k = createHash("sha256").update(key).digest("hex");
  const seconds = Math.ceil(windowMs / 1000);
  const [row] = await withService((tx) => tx<{ count: number; windowStart: Date }[]>`
    insert into rate_limits (key, window_start, count) values (${k}, now(), 1)
    on conflict (key) do update set
      count = case when rate_limits.window_start < now() - make_interval(secs => ${seconds}) then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start < now() - make_interval(secs => ${seconds}) then now() else rate_limits.window_start end
    returning count, window_start`);
  // Occasionally clear expired windows so the table stays small.
  if (Math.random() < 0.01) await withService((tx) => tx`delete from rate_limits where window_start < now() - interval '1 day'`);
  if (row.count <= limit) return { ok: true, retryAfterMs: 0 };
  return { ok: false, retryAfterMs: Math.max(0, new Date(row.windowStart).getTime() + windowMs - Date.now()) };
}
