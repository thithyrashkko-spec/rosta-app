import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";

// Pages staff are allowed to open. Everything else sends them back to the rota.
const STAFF_ALLOWED_PREFIXES = ["/rota", "/leave-calendar", "/login"];

export default auth((req) => {
  const { pathname, origin } = req.nextUrl;
  const isLoggedIn = !!req.auth;
  const isLoginPage = pathname.startsWith("/login");
  const role = (req.auth?.user as any)?.role as string | undefined;

  if (!isLoggedIn && !isLoginPage) {
    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (isLoggedIn && isLoginPage) {
    return NextResponse.redirect(new URL("/rota", origin));
  }

  // API routes are not page navigations, so they are left alone here.
  // Each API route still checks the role itself.
  const isApi = pathname.startsWith("/api");
  if (isLoggedIn && role !== "ADMIN" && !isApi) {
    const allowed = STAFF_ALLOWED_PREFIXES.some(
      (p) => pathname === p || pathname.startsWith(p + "/")
    );
    if (!allowed) {
      return NextResponse.redirect(new URL("/rota", origin));
    }
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico).*)"],
};
