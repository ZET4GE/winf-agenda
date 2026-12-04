import { SignJWT, jwtVerify } from "jose";

// Seguro para el middleware (edge): solo jose, sin next/headers.
export const COOKIE_NAME = "agenda-session";
const ISSUER = "winf-agenda";

function getSecret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET falta o tiene menos de 32 caracteres");
  return new TextEncoder().encode(s);
}

export async function signSession() {
  return new SignJWT({ u: "williams" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(ISSUER)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecret());
}

/** Al cambiar la contraseña, `agenda contrasena` rota SESSION_SECRET: todas las sesiones quedan inválidas. */
export async function verifyToken(token: string | undefined) {
  if (!token) return false;
  try {
    await jwtVerify(token, getSecret(), { algorithms: ["HS256"], issuer: ISSUER, audience: ISSUER });
    return true;
  } catch {
    return false;
  }
}

export const cookieOptions = {
  httpOnly: true,
  // En producción siempre detrás de Cloudflare (HTTPS)
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  maxAge: 60 * 60 * 24 * 7,
  path: "/",
};
