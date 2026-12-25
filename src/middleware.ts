/**
 * FocusOS middleware: security headers (CSP with per-request nonce), and
 * lightweight auth redirects at the edge. Real authorization always happens
 * server-side in route handlers / server components.
 */

import { NextResponse, type NextRequest } from "next/server";
import { verifySession } from "@/lib/auth/session";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/ideas",
  // Wave #86 — «ترکیب و ادغام منوها»: the pre-consolidation routes stay
  // protected BY DESIGN — they still exist as redirect stubs into the
  // merged surfaces (/scoring → /ideas?tab=scoring, /planner →
  // /tasks?tab=plan, /pauses → /adaptive?tab=pauses, /opportunities →
  // /finance?tab=opportunities, /decisions + /evidence → /risks?tab=…,
  // /weekly-review → /reports?tab=weekly, /profile →
  // /settings?tab=operational), and a redirect must never leak page
  // existence to an unauthenticated visitor either.
  "/scoring",
  "/projects",
  "/experiments",
  "/opportunities",
  "/tasks",
  "/planner",
  "/focus",
  // Wave #86 — /pauses was MISSING from this edge list (the layout's
  // getSessionUser guard caught it instead); with the route becoming a
  // redirect stub into /adaptive the edge protection is closed too.
  "/pauses",
  "/agent",
  "/finance",
  "/risks",
  "/evidence",
  "/decisions",
  "/reports",
  "/weekly-review",
  "/profile",
  "/settings",
  // Wave #84 — /ai-status merged into /settings (AiStatusPanel card); the
  // standalone route no longer exists, so it is no longer a protected page.
  "/help",
  // Wave #89 — «صفحهٔ اختصاصی نتایج جست‌وجو»: the ⌘K palette's «در متن»
  // chip redirects here (/search?q=…&in=body). A protected page like every
  // other dashboard surface — a redirect target must never leak its
  // existence to an unauthenticated visitor either; the (dashboard)
  // layout's session guard backs this up server-side.
  "/search",
];

const AUTH_PAGES = [
  "/login",
  "/register",
  // Wave 0.28.0 — password recovery pages are auth pages too: a signed-in
  // visitor has no business on them (redirect to /dashboard), and the
  // recovery flow itself is for the signed-OUT state.
  "/forgot",
  "/reset",
];
const SESSION_COOKIE = "fos_session";

function buildCsp(nonce: string, isProd: boolean): string {
  const scriptSrc = isProd
    ? `'self' 'nonce-${nonce}' 'strict-dynamic'`
    : `'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval'`; // dev needs eval for HMR
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

export async function middleware(req: NextRequest): Promise<NextResponse> {
  const { pathname } = req.nextUrl;
  // A cookie only counts as a session when its HMAC signature + expiry are valid;
  // stale cookies must NOT trigger redirects (prevents /login <-> /dashboard loops).
  const hasValidSession = Boolean(await verifySession(req.cookies.get(SESSION_COOKIE)?.value));
  const isProd = process.env.NODE_ENV === "production";

  // The nonce is generated per request; it travels BOTH ways:
  //  - on the request headers, so server components (root layout) can read it
  //    via headers() and stamp the inline theme boot script — without the
  //    nonce attribute, the CSP below BLOCKS that script and the dark-first
  //    default never applies (found live: <html> rendered with no theme class);
  //  - on the response CSP, so Next propagates it to its own scripts.
  const nonce = crypto.randomUUID().replace(/-/g, "");

  let response: NextResponse;
  const isProtected = PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
  const isAuthPage = AUTH_PAGES.includes(pathname);

  if (isProtected && !hasValidSession) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    response = NextResponse.redirect(url);
  } else if (isAuthPage && hasValidSession) {
    const url = req.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    response = NextResponse.redirect(url);
  } else {
    const requestHeaders = new Headers(req.headers);
    requestHeaders.set("x-focusos-nonce", nonce);
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }

  response.headers.set("Content-Security-Policy", buildCsp(nonce, isProd));
  // Reconciliation wave 0.27.1-E — HSTS in production only: once the browser
  // has seen it, every http:// navigation is upgraded before it leaves the
  // client (the CSP already carries upgrade-insecure-requests; HSTS covers
  // the first navigation too and strips scheme downgrades for 2 years).
  // Dev stays header-free so http://localhost keeps working without warnings.
  if (isProd) {
    response.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  }
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.headers.set("x-focusos-nonce", nonce);
  return response;
}

export const config = {
  matcher: [
    // everything except static assets and Next internals
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?|txt|xml)$).*)",
  ],
};
