// Pure, edge-safe helpers for sending a signed-out request to the login page.
// Used by middleware.ts; kept dependency-free so the unit tests can load it.

/** The path inside the app, without a leading basePath.
 *
 *  Under the Auth.js middleware wrapper the request can arrive with or without
 *  the basePath on its pathname: when AUTH_URL is set, next-auth rebuilds the
 *  request as a fresh NextRequest (reqWithEnvURL), which forgets Next's
 *  basePath, so `nextUrl.pathname` is "/SHSKPIs/…" and `nextUrl.basePath` is
 *  "". Stripping it here makes both shapes give the same answer. */
export function appPath(pathname: string, basePath: string): string {
  if (!basePath) return pathname || "/";
  if (pathname === basePath) return "/";
  if (pathname.startsWith(`${basePath}/`)) return pathname.slice(basePath.length);
  return pathname || "/";
}

export type LoginRedirectTarget = { kind: "api" } | { kind: "page"; url: URL };

/** Where a signed-out request should go: API callers get a 401 (kind "api"),
 *  pages get the login URL with a callbackUrl back to where they were. */
export function loginRedirectTarget({
  pathname,
  search,
  origin,
  basePath,
}: {
  pathname: string;
  search: string;
  origin: string;
  basePath: string;
}): LoginRedirectTarget {
  const path = appPath(pathname, basePath);
  if (path === "/api" || path.startsWith("/api/")) return { kind: "api" };

  const url = new URL(`${basePath}/login`, origin);
  if (path !== "/" && !path.includes("/login")) {
    url.searchParams.set("callbackUrl", path + search);
  }
  return { kind: "page", url };
}
