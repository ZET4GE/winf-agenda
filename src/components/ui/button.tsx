import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps } from "react";
import { cn } from "./cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "md" | "sm" | "icon";

const variants: Record<Variant, string> = {
  primary: "bg-turquesa text-vacio font-medium hover:bg-[#2adbe1]",
  secondary: "bg-grafito text-niebla border border-transparent hover:border-filete-hover hover:text-titulo",
  ghost: "text-tenue hover:text-titulo hover:bg-grafito",
  danger: "bg-grafito text-rojo border border-transparent hover:border-rojo/50",
};
const sizes: Record<Size, string> = {
  md: "min-h-11 px-4 text-[15px] lg:min-h-9 lg:text-[13px]",
  sm: "min-h-9 px-3 text-[13px] lg:min-h-8",
  icon: "size-11 lg:size-9",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-md transition-colors duration-150 ease-out disabled:opacity-50 disabled:cursor-not-allowed select-none whitespace-nowrap",
    variants[variant], sizes[size], extra,
  );
}

export function Button({ variant, size, className, type = "button", ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type={type} className={buttonClass(variant, size, className)} {...p} />;
}

export function LinkButton({ variant, size, className, ...p }:
  ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...p} />;
}

/** Enlace externo (tel:, wa.me) con estilo de botón */
export function AnchorButton({ variant, size, className, ...p }:
  React.AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant; size?: Size }) {
  return <a className={buttonClass(variant, size, className)} {...p} />;
}
