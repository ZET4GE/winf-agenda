"use server";
import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSession, deleteSession } from "@/lib/auth";

// Backoff por IP (Cloudflare manda la IP real en cf-connecting-ip). 5 fallos = 15 min.
const fails = new Map<string, { n: number; until: number }>();
const DUMMY_HASH = "$2a$12$CwTycUXWue0Thq9StjUM0uJ8.4v1p1Kc3oGq0bQ9eM5YQ6hW7r1wW";
const Pw = z.string().min(1).max(72);

export async function login(_: string | null, form: FormData): Promise<string | null> {
  const h = await headers();
  const ip = h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const f = fails.get(ip);
  if (f && f.until > Date.now()) return "Demasiados intentos. Probá en unos minutos.";

  const parsed = Pw.safeParse(form.get("password"));
  const hash = process.env.ADMIN_PASSWORD_HASH || DUMMY_HASH;
  // Comparación siempre, para tiempo constante aunque la entrada sea inválida
  const ok = (await bcrypt.compare(parsed.success ? parsed.data : "x", hash)) && parsed.success && !!process.env.ADMIN_PASSWORD_HASH;
  if (!ok) {
    const n = (f?.n ?? 0) + 1;
    fails.set(ip, { n: n >= 5 ? 0 : n, until: n >= 5 ? Date.now() + 15 * 60_000 : 0 });
    return "Contraseña incorrecta";
  }
  fails.delete(ip);
  await createSession();
  redirect("/");
}

export async function logout() {
  await deleteSession();
  redirect("/login");
}
