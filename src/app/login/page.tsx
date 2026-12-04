"use client";
import { useActionState } from "react";
import { login } from "./actions";

export default function LoginPage() {
  const [error, action, pending] = useActionState(login, null);
  return (
    <main className="min-h-dvh grid place-items-center p-6">
      <form action={action} className="w-full max-w-sm space-y-4 rounded-xl border border-white/10 bg-white/5 p-6">
        <div>
          <p className="font-semibold tracking-wide text-[#13B5A6]">WINF</p>
          <h1 className="text-xl font-semibold">Agenda</h1>
        </div>
        <input name="password" type="password" autoComplete="current-password" maxLength={72} placeholder="Contraseña" autoFocus required
          className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2" />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button disabled={pending} className="w-full rounded-lg bg-[#13B5A6] px-3 py-2 font-medium text-black">
          {pending ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </main>
  );
}
