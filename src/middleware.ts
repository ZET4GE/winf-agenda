import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_NAME, verifyToken } from "@/lib/session";

export async function middleware(req: NextRequest) {
  let ok = false;
  try {
    ok = await verifyToken(req.cookies.get(COOKIE_NAME)?.value);
  } catch {
    ok = false;
  }
  // Next 15.5 rechaza un Location relativo en el middleware (ERR_INVALID_URL => 500).
  // Detrás de Cloudflare req.url apunta a 127.0.0.1:3000, así que se ancla a APP_URL cuando está definida.
  if (!ok) {
    let base: string | URL = req.nextUrl.clone();
    try { if (process.env.APP_URL) base = new URL(process.env.APP_URL); } catch { /* APP_URL inválida: usa el host del request */ }
    return NextResponse.redirect(new URL("/login", base), 307);
  }
  return NextResponse.next();
}

// Públicas solo: /login, /api/health, assets de Next, logos (/brand), íconos y manifest
export const config = {
  matcher: ["/((?!login$|api/health$|_next/|favicon\\.ico$|manifest\\.webmanifest$|brand/|apple-icon\\.png$|icon\\.png$).*)"],
};
