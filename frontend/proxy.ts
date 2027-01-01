import { NextResponse, type NextRequest } from "next/server";

/**
 * Cheap first gate: private areas need a session cookie, otherwise redirect to /login.
 * The real check (valid session, correct role) happens server-side in the route-group layouts
 * and again on every API call in the Rust backend.
 */
export function proxy(req: NextRequest) {
  if (!req.cookies.has("evalsuite_session")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(req.nextUrl.pathname)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/admin/:path*", "/student/:path*", "/exam/:path*"] };
