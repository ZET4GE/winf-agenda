"use server";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { createSession, deleteSession } from "@/lib/session";

// Bloqueo simple en memoria: 5 intentos fallidos = 10 minutos (un solo usuario)
let fails = 0;
let lockedUntil = 0;

export async function login(_: string | null, form: FormData): Promise<string | null> {
  if (lockedUntil > Date.now()) return "Demasiados intentos. Probá en unos minutos.";
  const ok = await bcrypt.compare(String(form.get("password") ?? ""), process.env.ADMIN_PASSWORD_HASH ?? "");
  if (!ok) {
    fails += 1;
    if (fails >= 5) { lockedUntil = Date.now() + 10 * 60_000; fails = 0; }
    return "Contraseña incorrecta";
  }
  fails = 0;
  await createSession();
  redirect("/");
}

export async function logout() {
  await deleteSession();
  redirect("/login");
}
