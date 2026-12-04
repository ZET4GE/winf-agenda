import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_NAME, verifyToken } from "@/lib/session";

export async function middleware(req: NextRequest) {
  const ok = await verifyToken(req.cookies.get(COOKIE_NAME)?.value);
  if (!ok) return NextResponse.redirect(new URL("/login", req.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|api/health|_next|favicon.ico|manifest.webmanifest|icon).*)"],
};
