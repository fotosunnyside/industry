import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { reportError } from "@/lib/error-report";
import { rateLimit } from "@/lib/rate-limit";

const Body = z.object({ message: z.string().max(2000), name: z.string().max(200).optional(), stack: z.string().max(8000).optional(), digest: z.string().max(200).optional(), path: z.string().max(500).optional() });

/** Browser error reports from the error boundaries. Size- and rate-limited. */
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!(await rateLimit(`client-error:${ip}`, 30, 60 * 60 * 1000)).ok) return new NextResponse(null, { status: 429 });
  const text = await req.text();
  if (text.length > 12_000) return new NextResponse(null, { status: 413 });
  let parsed;
  try {
    parsed = Body.safeParse(JSON.parse(text));
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  if (!parsed.success) return new NextResponse(null, { status: 400 });
  await reportError({ ...parsed.data, source: "client" });
  return new NextResponse(null, { status: 204 });
}
