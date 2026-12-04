import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_NAME, verifyToken } from "@/lib/session";

export async function middleware(req: NextRequest) {
  let ok = false;
  try {
    ok = await verifyToken(req.cookies.get(COOKIE_NAME)?.value);
  } catch {
    ok = false;
  }
  if (!ok) return NextResponse.redirect(new URL("/login", req.url));
  return NextResponse.next();
}

// Públicas solo: /login, /api/health, assets de Next, ícono y manifest (anclados)
export const config = {
  matcher: ["/((?!login$|api/health$|_next/|favicon\\.ico$|manifest\\.webmanifest$|icon).*)"],
};
