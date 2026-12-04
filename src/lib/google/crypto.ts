// Cifrado del refresh token en reposo: AES-256-GCM con TOKEN_ENC_KEY (32 bytes en base64).
// Formato: v1:<iv>:<tag>:<ciphertext>, todo en base64.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export function getEncKey(raw = process.env.TOKEN_ENC_KEY): Buffer {
  if (!raw) throw new Error("TOKEN_ENC_KEY falta (32 bytes en base64: openssl rand -base64 32)");
  const key = Buffer.from(raw.trim(), "base64");
  if (key.length !== 32) throw new Error("TOKEN_ENC_KEY debe ser de 32 bytes en base64");
  return key;
}

export function encryptToken(plain: string, key = getEncKey()): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}

export function decryptToken(enc: string, key = getEncKey()): string {
  const [v, iv, tag, ct] = enc.split(":");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("Token cifrado con formato inválido");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
}
