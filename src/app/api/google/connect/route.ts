import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { GOOGLE_SCOPE, googleCredentials, parseAppUrl, redirectUri } from "@/lib/google/config";
import { signState, STATE_COOKIE } from "@/lib/google/state";

export const dynamic = "force-dynamic";

// Redirecciones relativas (Location) o a Google: detrás del tunnel req.url apunta a 127.0.0.1
const go = (location: string) => new NextResponse(null, { status: 307, headers: { Location: location } });

export async function GET() {
  try { await requireSession(); } catch { return go("/login"); }
  const cred = googleCredentials();
  let uri: string;
  try { uri = redirectUri(parseAppUrl()); } catch { return go("/ajustes?google=config"); }
  if (!cred) return go("/ajustes?google=config");

  const { state, nonce } = await signState();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: cred.clientId, redirect_uri: uri, response_type: "code", scope: GOOGLE_SCOPE,
    access_type: "offline", prompt: "consent", include_granted_scopes: "true", state,
  }).toString();
  const res = go(url.toString());
  res.cookies.set(STATE_COOKIE, nonce, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 600, path: "/api/google" });
  return res;
}
