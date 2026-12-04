import { AnchorButton } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { telLink, waLink } from "./format";

export function ProspectActions({ phone, company, size = "sm" }: { phone: string | null; company: string; size?: "sm" | "md" }) {
  const tel = telLink(phone), wa = waLink(phone);
  if (!tel) return <p className="text-[12px] text-tenue">Sin teléfono cargado.</p>;
  return (
    <div className="flex gap-2">
      <AnchorButton href={tel} variant="secondary" size={size} aria-label={`Llamar a ${company}`} className="flex-1"><Icon name="phone" size={16} />Llamar</AnchorButton>
      {wa && <AnchorButton href={wa} target="_blank" rel="noopener noreferrer" variant="secondary" size={size} aria-label={`WhatsApp a ${company}`} className="flex-1"><Icon name="chat" size={16} />WhatsApp</AnchorButton>}
    </div>
  );
}
