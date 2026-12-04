// Configuración de Google: APP_URL validada, redirect URI y credenciales OAuth.
export const GOOGLE_SCOPE = "https://www.googleapis.com/auth/calendar";

/** APP_URL: origen https (o http en localhost), sin path ni barra final. Nunca se deriva de req.url. */
export function parseAppUrl(raw = process.env.APP_URL): string {
  if (!raw) throw new Error("APP_URL falta (ej: https://agenda.winf.com.ar)");
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new Error("APP_URL no es una URL válida"); }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) throw new Error("APP_URL debe ser https");
  if (u.pathname !== "/" || u.search || u.hash || u.username || u.password) throw new Error("APP_URL debe ser solo el origen, sin path");
  return u.origin;
}

export const redirectUri = (appUrl = parseAppUrl()) => `${appUrl}/api/google/callback`;

export function googleCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** Texto para Ajustes: qué falta configurar, o null si está todo. */
export function configProblem(): string | null {
  if (!googleCredentials()) return "Faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET (corré `agenda google` en el CT).";
  try { parseAppUrl(); } catch (e) { return e instanceof Error ? e.message : "APP_URL inválida"; }
  try { if (!process.env.TOKEN_ENC_KEY) throw new Error("TOKEN_ENC_KEY falta"); } catch (e) { return (e as Error).message; }
  return null;
}
