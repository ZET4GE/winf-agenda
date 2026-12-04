// Utilidades de formato para texto generado por IA (puro).
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** HTML de Telegram seguro: solo <b>, <i>, <code>; todo lo demás se escapa. */
export function sanitizeTelegramHtml(raw: string): string {
  const cleaned = raw.replace(/^```(?:html)?\s*|\s*```$/g, "").trim();
  return esc(cleaned.replace(/&(amp|lt|gt);/g, (_, e: string) => ({ amp: "&", lt: "<", gt: ">" })[e]!))
    .replace(/&lt;(\/?)(b|i|code)&gt;/gi, (_, s: string, t: string) => `<${s}${t.toLowerCase()}>`);
}
