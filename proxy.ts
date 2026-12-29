import {randomBytes} from "node:crypto";
import {NextResponse, type NextRequest} from "next/server";

// The framework reads the request's policy to attach the nonce to its bootstrap scripts.
export function proxy(request: NextRequest) {
  const nonce = randomBytes(18).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const policy = [
    "default-src 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "form-action 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'" + (dev ? " ws: wss:" : ""),
    "script-src 'self' 'nonce-" + nonce + "' 'strict-dynamic'" + (dev ? " 'unsafe-eval'" : ""),
    "script-src-attr 'none'",
    "style-src 'self' " + (dev ? "'unsafe-inline'" : "'nonce-" + nonce + "'"),
    // Club colours are assigned with inline CSS custom properties on the pitch.
    "style-src-attr 'unsafe-inline'",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({request: {headers}});
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "private, no-store");
  const {pathname, searchParams} = request.nextUrl;
  if (!process.env.CRICKET_ORIGIN || process.env.CRICKET_WIFI_SHARE !== undefined ||
      pathname === "/results" || (pathname === "/multiplayer" && searchParams.has("room")) || (pathname === "/free" && ["xi", "invite", "challenge"].some(key => searchParams.has(key)))) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
}

export const config = {
  matcher: "/((?!api/|_next/static/|_next/image|favicon.ico|icon.svg).*)",
};
