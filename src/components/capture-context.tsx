"use client";
import { createContext, useCallback, useContext, useEffect, useState, useTransition, type ReactNode } from "react";
import { quickCapture } from "@/app/actions";
import { Sheet } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { actionError } from "./types";

const Ctx = createContext<{ open: () => void }>({ open: () => {} });
export const useCapture = () => useContext(Ctx);

export function CaptureProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const open = useCallback(() => setOpen(true), []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "n" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      setOpen(true);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!msg || msg.kind !== "ok") return;
    const t = setTimeout(() => setMsg(null), 2500);
    return () => clearTimeout(t);
  }, [msg]);

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const value = text.trim();
    if (!value) return;
    start(async () => {
      try {
        const r = await quickCapture(value);
        const err = actionError(r);
        if (err) { setMsg({ kind: "err", text: err }); return; }
        setText(""); setOpen(false);
        setMsg({ kind: "ok", text: "Anotado. Está en tu bandeja." });
      } catch {
        setMsg({ kind: "err", text: "No se pudo guardar. Probá de nuevo." });
      }
    });
  }

  return (
    <Ctx.Provider value={{ open }}>
      {children}
      <Sheet open={isOpen} onClose={() => { setOpen(false); setMsg(null); }} title="Captura rápida">
        <form onSubmit={submit} className="space-y-3">
          <label htmlFor="capture-text" className="block text-[13px] text-tenue">
            Anotá lo que se te ocurra: una idea, un pendiente, un dato de un cliente. Después lo ordenás.
          </label>
          <Textarea id="capture-text" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ej: pasar por la panadería de la ruta, preguntar por las cámaras"
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(); }} />
          {msg?.kind === "err" && <p role="alert" className="text-sm text-rojo">{msg.text}</p>}
          <div className="flex items-center justify-between gap-3">
            <span className="hidden font-mono text-[11px] text-tenue lg:inline">Ctrl + Enter para guardar</span>
            <Button type="submit" disabled={pending || !text.trim()} className="ml-auto">{pending ? "Guardando…" : "Guardar en la bandeja"}</Button>
          </div>
        </form>
      </Sheet>
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center px-4 lg:bottom-6">
        {msg?.kind === "ok" && <div className="anim-fade rounded-md border border-filete-hover bg-obsidiana px-3 py-2 text-[13px] text-niebla">{msg.text}</div>}
      </div>
    </Ctx.Provider>
  );
}
