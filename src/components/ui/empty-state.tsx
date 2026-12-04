import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";

export function EmptyState({ icon = "sparkle", title, children, action }:
  { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-filete px-6 py-12 text-center">
      <span className="grid size-10 place-items-center rounded-md bg-obsidiana text-tenue"><Icon name={icon} size={20} /></span>
      <h3 className="text-[15px] font-medium text-titulo">{title}</h3>
      {children && <p className="max-w-sm text-[13px] text-tenue">{children}</p>}
      {action}
    </div>
  );
}
