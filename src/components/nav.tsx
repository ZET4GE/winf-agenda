"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/login/actions";
import { Icon, type IconName } from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";
import { useCapture } from "./capture-context";

const items: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Hoy", icon: "sun" },
  { href: "/tareas", label: "Tareas", icon: "list" },
  { href: "/pipeline", label: "Pipeline", icon: "funnel" },
  { href: "/objetivos", label: "Objetivos", icon: "target" },
];

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
}

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <span className="grid size-8 place-items-center rounded-lg bg-brand text-sm font-bold text-brand-ink">W</span>
      <span className="font-semibold leading-none">WINF <span className="text-muted font-normal">Agenda</span></span>
    </span>
  );
}

export function Sidebar({ inbox }: { inbox: number }) {
  const path = usePathname();
  const { open } = useCapture();
  const all = [...items, { href: "/inbox", label: "Bandeja", icon: "inbox" as IconName }];
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-surface/60 p-4 lg:flex">
      <div className="px-2 py-2"><Logo /></div>
      <button type="button" onClick={open}
        className="mt-5 flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand font-semibold text-brand-ink hover:brightness-110">
        <Icon name="plus" /> Captura rápida <kbd className="rounded bg-black/20 px-1.5 text-xs">n</kbd>
      </button>
      <nav aria-label="Principal" className="mt-5 flex flex-1 flex-col gap-1">
        {all.map((i) => {
          const active = isActive(path, i.href);
          return (
            <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined}
              className={cn("flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] transition",
                active ? "bg-brand/15 text-brand font-medium" : "text-muted hover:bg-surface-2 hover:text-fg")}>
              <Icon name={i.icon} />
              <span className="flex-1">{i.label}</span>
              {i.href === "/inbox" && inbox > 0 && <span className="rounded-full bg-brand px-2 text-xs font-semibold text-brand-ink tabular-nums">{inbox}</span>}
            </Link>
          );
        })}
      </nav>
      <form action={logout}>
        <button type="submit" className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-muted hover:bg-surface-2 hover:text-fg">
          <Icon name="logout" /> Salir
        </button>
      </form>
    </aside>
  );
}

export function MobileTop({ inbox }: { inbox: number }) {
  return (
    <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-bg/90 px-4 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
      <div className="flex min-h-14 items-center"><Logo /></div>
      <div className="flex items-center">
        <Link href="/inbox" aria-label={inbox ? `Bandeja, ${inbox} sin ordenar` : "Bandeja"}
          className="relative grid size-11 place-items-center rounded-lg text-muted hover:text-fg">
          <Icon name="inbox" />
          {inbox > 0 && <span className="absolute right-1 top-1 min-w-5 rounded-full bg-brand px-1 text-center text-[11px] font-bold leading-5 text-brand-ink tabular-nums">{inbox}</span>}
        </Link>
        <form action={logout}>
          <button type="submit" aria-label="Salir" className="grid size-11 place-items-center rounded-lg text-muted hover:text-fg"><Icon name="logout" /></button>
        </form>
      </div>
    </header>
  );
}

export function BottomNav() {
  const path = usePathname();
  const { open } = useCapture();
  const link = (i: (typeof items)[number]) => {
    const active = isActive(path, i.href);
    return (
      <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined}
        className={cn("flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px]", active ? "text-brand font-semibold" : "text-muted")}>
        <Icon name={i.icon} size={22} />
        {i.label}
      </Link>
    );
  };
  return (
    <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <div className="mx-auto flex max-w-xl items-center">
        {link(items[0])}
        {link(items[1])}
        <div className="flex flex-1 justify-center">
          <button type="button" onClick={open} aria-label="Captura rápida"
            className="-mt-6 grid size-14 place-items-center rounded-full bg-brand text-brand-ink shadow-lg shadow-black/50 ring-4 ring-bg active:scale-95">
            <Icon name="plus" size={28} strokeWidth={2.5} />
          </button>
        </div>
        {link(items[2])}
        {link(items[3])}
      </div>
    </nav>
  );
}
