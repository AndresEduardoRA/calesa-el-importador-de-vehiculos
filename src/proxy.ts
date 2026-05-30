import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/session";
import { verifyClientSessionToken } from "@/lib/client-session";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // /cliente/* — verify JWT cookie, bypass Supabase auth
  if (pathname.startsWith("/cliente")) {
    if (pathname === "/cliente/logout") return NextResponse.next({ request });

    const session = await verifyClientSessionToken(request);
    if (!session) {
      const url = request.nextUrl.clone();
      url.pathname = "/auth/login";
      url.searchParams.set("reason", "expired");
      return NextResponse.redirect(url);
    }

    return NextResponse.next({ request });
  }

  // All other routes — Supabase session refresh + route gating
  return updateSession(request);
}

export const config = {
  matcher: [
    {
      source:
        "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
