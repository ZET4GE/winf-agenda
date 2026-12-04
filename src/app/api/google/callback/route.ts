import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { gcalSyncState, oauthTokens } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { googleCredentials, parseAppUrl, redirectUri } from "@/lib/google/config";
import { encryptToken } from "@/lib/google/crypto";
import { STATE_COOKIE, verifyState } from "@/lib/google/state";
import { TOKEN_URL, resetTokenCache } from "@/lib/google/api";

export const dynamic = "force-dynamic";

const go = (location: string) => {
  const res = new NextResponse(null, { status: 307, headers: { Location: location } });
  res.cookies.set(STATE_COOKIE, "", { path: "/api/google", maxAge: 0 });
  return res;
};

export async function GET(req: NextRequest) {
  try { await requireSession(); } catch { return go("/login"); }
  const q = req.nextUrl.searchParams;
  if (q.get("error")) return go("/ajustes?google=denegado");
  if (!(await verifyState(q.get("state"), req.cookies.get(STATE_COOKIE)?.value))) return go("/ajustes?google=state");
  const code = q.get("code");
  const cred = googleCredentials();
  if (!code || !cred) return go("/ajustes?google=config");

  let uri: string;
  try { uri = redirectUri(parseAppUrl()); } catch { return go("/ajustes?google=config"); }

  try {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: cred.clientId, client_secret: cred.clientSecret, redirect_uri: uri, grant_type: "authorization_code" }),
    });
    if (!res.ok) { console.error("[google] intercambio de code falló:", res.status); return go("/ajustes?google=token"); }
    const j = (await res.json()) as { refresh_token?: string; scope?: string };
    if (!j.refresh_token) return go("/ajustes?google=sinrefresh");
    if (!j.scope?.split(" ").includes("https://www.googleapis.com/auth/calendar")) return go("/ajustes?google=scope");
    const enc = encryptToken(j.refresh_token);
    await db.insert(oauthTokens).values({ provider: "google", refreshTokenEnc: enc, scope: j.scope })
      .onConflictDoUpdate({ target: oauthTokens.provider, set: { refreshTokenEnc: enc, scope: j.scope, updatedAt: new Date() } });
    // Conexión nueva: sync completa y sin error viejo (el id de "WINF Agenda" se conserva)
    await db.delete(gcalSyncState).where(eq(gcalSyncState.gcalCalendarId, "primary"));
    resetTokenCache();
  } catch (e) {
    console.error("[google] callback:", e instanceof Error ? e.message : e);
    return go("/ajustes?google=token");
  }
  return go("/ajustes?google=ok");
}
