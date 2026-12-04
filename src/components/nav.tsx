"use client";
import Image from "next/image";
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
  return <Image unoptimized src="/brand/logo-horizontal.png" alt="WINF" width={1200} height={448} priority className="h-8 w-auto" />;
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-filete-hover px-1.5 font-mono text-[11px] leading-4 text-tenue">{children}</kbd>;
}

function Count({ n }: { n: number }) {
  return <span className="font-mono text-[11px] tabular-nums text-tenue">{n}</span>;
}

export function Sidebar({ inbox }: { inbox: number }) {
  const path = usePathname();
  const { open } = useCapture();
  const all = [...items, { href: "/inbox", label: "Bandeja", icon: "inbox" as IconName }];
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col border-r border-filete bg-carbono px-2 py-3 lg:flex">
      <div className="flex items-center gap-2 px-2 pb-1 pt-1">
        <Logo />
        <span className="font-mono text-[11px] text-tenue">Agenda</span>
      </div>
      <button type="button" onClick={open}
        className="mt-4 flex h-8 items-center gap-2 rounded-md bg-grafito px-2.5 text-[13px] text-niebla transition-colors duration-150 hover:text-titulo">
        <Icon name="plus" size={15} /> <span className="flex-1 text-left">Captura rápida</span> <Kbd>n</Kbd>
      </button>
      <nav aria-label="Principal" className="mt-4 flex flex-1 flex-col gap-0.5">
        {all.map((i) => {
          const active = isActive(path, i.href);
          return (
            <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined}
              className={cn("relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors duration-150",
                active ? "bg-grafito text-titulo" : "text-tenue hover:bg-obsidiana hover:text-niebla")}>
              {active && <span aria-hidden className="absolute -left-2 top-1.5 h-5 w-0.5 rounded-full bg-turquesa" />}
              <Icon name={i.icon} size={16} />
              <span className="flex-1">{i.label}</span>
              {i.href === "/inbox" && inbox > 0 && <Count n={inbox} />}
            </Link>
          );
        })}
      </nav>
      <Link href="/ajustes" aria-current={isActive(path, "/ajustes") ? "page" : undefined}
        className={cn("flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors duration-150 hover:bg-obsidiana hover:text-niebla",
          isActive(path, "/ajustes") ? "text-titulo" : "text-tenue")}>
        <Icon name="gear" size={16} /> Ajustes
      </Link>
      <form action={logout}>
        <button type="submit" className="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-[13px] text-tenue transition-colors duration-150 hover:bg-obsidiana hover:text-niebla">
          <Icon name="logout" size={16} /> Salir
        </button>
      </form>
    </aside>
  );
}

export function MobileTop({ inbox }: { inbox: number }) {
  return (
    <header className="sticky top-0 z-30 flex items-center justify-between border-b border-filete bg-carbono px-4 pt-[env(safe-area-inset-top)] lg:hidden">
      <div className="flex min-h-12 items-center gap-2.5">
        <Image unoptimized src="/brand/isotipo.png" alt="WINF" width={512} height={512} priority className="size-7" />
        <span className="text-[15px] font-medium tracking-[-0.02em] text-titulo">Agenda</span>
      </div>
      <div className="flex items-center">
        <Link href="/inbox" aria-label={inbox ? `Bandeja, ${inbox} sin ordenar` : "Bandeja"}
          className="relative flex h-11 items-center gap-1.5 rounded-md px-2.5 text-tenue hover:text-titulo">
          <Icon name="inbox" size={20} />
          {inbox > 0 && <Count n={inbox} />}
        </Link>
        <Link href="/ajustes" aria-label="Ajustes" className="grid size-11 place-items-center rounded-md text-tenue hover:text-titulo"><Icon name="gear" size={20} /></Link>
        <form action={logout}>
          <button type="submit" aria-label="Salir" className="grid size-11 place-items-center rounded-md text-tenue hover:text-titulo"><Icon name="logout" size={20} /></button>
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
        className={cn("relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] transition-colors duration-150", active ? "text-titulo" : "text-tenue")}>
        {active && <span aria-hidden className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-turquesa" />}
        <Icon name={i.icon} size={20} />
        {i.label}
      </Link>
    );
  };
  return (
    <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-filete bg-carbono pb-[env(safe-area-inset-bottom)] lg:hidden">
      <div className="mx-auto flex max-w-xl items-center">
        {link(items[0])}
        {link(items[1])}
        <div className="flex flex-1 justify-center">
          <button type="button" onClick={open} aria-label="Captura rápida"
            className="grid size-11 place-items-center rounded-md border border-filete-hover bg-grafito text-titulo transition-colors duration-150 hover:border-tenue">
            <Icon name="plus" size={22} />
          </button>
        </div>
        {link(items[2])}
        {link(items[3])}
      </div>
    </nav>
  );
}

export function CaptureButton() {
  const { open } = useCapture();
  return (
    <button type="button" onClick={open}
      className="inline-flex h-9 shrink-0 items-center gap-2 rounded-md bg-turquesa px-3 text-[13px] font-medium text-vacio transition-colors duration-150 hover:bg-[#2adbe1]">
      <Icon name="plus" size={16} /> Capturar <kbd className="hidden rounded border border-vacio/30 px-1 font-mono text-[11px] lg:inline">n</kbd>
    </button>
  );
}
