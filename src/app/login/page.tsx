"use client";
import { useActionState } from "react";
import Image from "next/image";
import { login } from "./actions";

export default function LoginPage() {
  const [error, action, pending] = useActionState(login, null);
  return (
    <main className="min-h-dvh grid place-items-center bg-vacio p-6">
      <form action={action} className="anim-rise w-full max-w-sm space-y-5 rounded-xl border border-filete bg-carbono p-6">
        <div className="space-y-3">
          <Image unoptimized src="/brand/logo-horizontal.png" alt="WINF" width={1200} height={448} priority className="h-12 w-auto" />
          <h1 className="text-[20px]">Agenda</h1>
        </div>
        <input name="password" type="password" autoComplete="current-password" maxLength={72} placeholder="Contraseña" autoFocus required
          className="min-h-11 w-full rounded-md border border-filete bg-obsidiana px-3 text-base text-niebla transition-colors duration-150 placeholder:text-tenue hover:border-filete-hover focus-visible:border-turquesa focus-visible:outline-none" />
        {error && <p role="alert" className="text-[13px] text-rojo">{error}</p>}
        <button disabled={pending} className="min-h-11 w-full rounded-md bg-turquesa px-3 text-[15px] font-medium text-vacio transition-colors duration-150 hover:bg-[#2adbe1] disabled:opacity-50">
          {pending ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </main>
  );
}
