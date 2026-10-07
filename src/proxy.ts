import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

/**
 * Route protection. Only checks that a session cookie exists (fast redirect for
 * signed-out users); every page and action still verifies the session and the
 * user's company membership on the server.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let response = NextResponse.next({ request });
  let hasSession = Boolean(request.cookies.get("ie_session")?.value);

  if (supabaseUrl && supabaseKey) {
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          for (const c of toSet) request.cookies.set(c.name, c.value);
          response = NextResponse.next({ request });
          for (const c of toSet) response.cookies.set(c.name, c.value, c.options);
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    hasSession = Boolean(data.user);
  }

  if (!hasSession) {
    const target = pathname.startsWith("/app/new") ? "/sign-up" : "/sign-in";
    const url = request.nextUrl.clone();
    url.pathname = target;
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/app/:path*", "/admin/:path*"],
};
