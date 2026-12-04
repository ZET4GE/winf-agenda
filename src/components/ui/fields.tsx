import { useId } from "react";
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cn } from "./cn";

const base =
  "w-full rounded-md border border-filete bg-obsidiana px-3 text-base text-niebla transition-colors duration-150 placeholder:text-tenue hover:border-filete-hover focus-visible:border-turquesa focus-visible:outline-none lg:text-[14px]";

export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(base, "min-h-11 lg:min-h-9", className)} {...p} />;
}
export function Textarea({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(base, "py-2.5 leading-6", className)} {...p} />;
}
export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(base, "min-h-11 lg:min-h-9", className)} {...p}>
      {children}
    </select>
  );
}

/** Label siempre visible + control. Pasa el id al hijo vía render prop. */
export function Field({ label, hint, children, className }:
  { label: string; hint?: string; className?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="block text-[13px] font-medium text-niebla">{label}</label>
      {children(id)}
      {hint && <p className="text-[12px] text-tenue">{hint}</p>}
    </div>
  );
}
