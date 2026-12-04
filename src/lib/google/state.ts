// `state` del OAuth: JWT firmado con SESSION_SECRET, de 10 minutos, con nonce que además viaja en una cookie.
import { SignJWT, jwtVerify } from "jose";
import { randomBytes } from "node:crypto";

export const STATE_COOKIE = "agenda-gcal-state";
const AUD = "winf-agenda-gcal-oauth";

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET falta o tiene menos de 32 caracteres");
  return new TextEncoder().encode(s);
}

export async function signState(): Promise<{ state: string; nonce: string }> {
  const nonce = randomBytes(16).toString("hex");
  const state = await new SignJWT({ n: nonce }).setProtectedHeader({ alg: "HS256" }).setAudience(AUD).setIssuedAt().setExpirationTime("10m").sign(secret());
  return { state, nonce };
}

/** true solo si el state es válido, vigente y su nonce coincide con la cookie. */
export async function verifyState(state: string | null | undefined, cookieNonce: string | undefined): Promise<boolean> {
  if (!state || !cookieNonce) return false;
  try {
    const { payload } = await jwtVerify(state, secret(), { algorithms: ["HS256"], audience: AUD });
    return typeof payload.n === "string" && payload.n === cookieNonce;
  } catch {
    return false;
  }
}
