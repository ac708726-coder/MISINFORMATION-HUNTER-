import { NextResponse, type NextRequest } from "next/server";
import { API_URL, SITE_KEY } from "@/lib/server";

/** Runs before every request: passes API calls to the checking service, and gives each page its security rules. */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  return pathname.startsWith("/api/") ? toService(request, pathname + search) : withRules(request);
}

function toService(request: NextRequest, path: string) {
  const from = request.headers.get("sec-fetch-site");
  if (!["GET", "HEAD"].includes(request.method) && from && from !== "same-origin") {
    return NextResponse.json({ detail: "Please use the form on our website." }, { status: 403 });
  }
  // Send only what the service needs. Visitors can't choose their own address or key.
  const headers = new Headers();
  for (const name of ["accept", "content-type", "content-length"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set("x-site-key", SITE_KEY);
  // Vercel replaces x-forwarded-for with the real address. Elsewhere a visitor could fake it, so it isn't used.
  if (process.env.VERCEL) headers.set("x-visitor", request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown");
  return NextResponse.rewrite(new URL(path, API_URL), { request: { headers } });
}

function withRules(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV === "development";
  const rules = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'", // the lens, scale and headlines set sizes on elements
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("content-security-policy", rules); // Next.js reads the nonce from here
  const reply = NextResponse.next({ request: { headers } });
  reply.headers.set("content-security-policy", rules);
  return reply;
}

export const config = { matcher: ["/((?!_next/static|_next/image|icon.svg).*)"] };
