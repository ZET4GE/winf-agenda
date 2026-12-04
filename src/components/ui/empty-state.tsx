import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";

export function EmptyState({ icon = "sparkle", title, children, action }:
  { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line px-6 py-10 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-brand/15 text-brand"><Icon name={icon} size={24} /></span>
      <h3 className="text-base font-semibold">{title}</h3>
      {children && <p className="max-w-sm text-sm text-muted">{children}</p>}
      {action}
    </div>
  );
}
