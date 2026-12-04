import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_NAME, verifyToken } from "@/lib/session";

export async function middleware(req: NextRequest) {
  let ok = false;
  try {
    ok = await verifyToken(req.cookies.get(COOKIE_NAME)?.value);
  } catch {
    ok = false;
  }
  // Location relativo: detrás de Cloudflare, req.url apunta a 127.0.0.1:3000
  if (!ok) return new NextResponse(null, { status: 307, headers: { Location: "/login" } });
  return NextResponse.next();
}

// Públicas solo: /login, /api/health, assets de Next, logos (/brand), íconos y manifest
export const config = {
  matcher: ["/((?!login$|api/health$|_next/|favicon\\.ico$|manifest\\.webmanifest$|brand/|apple-icon\\.png$|icon\\.png$).*)"],
};
