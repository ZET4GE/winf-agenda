// Cerebro de IA: una sola puerta para llamar a Claude desde el worker y la web.
// Proveedor 1: CLI `claude -p` con la suscripción del usuario (CLAUDE_CODE_OAUTH_TOKEN de `claude setup-token`).
// Proveedor 2 (opcional): API de Anthropic con ANTHROPIC_API_KEY. Sin ninguno: ask() devuelve null y todo sigue sin IA.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import type { ZodType } from "zod";

export type AiKind = "triage" | "daily" | "weekly" | "next_steps";
export type AiModel = "haiku" | "sonnet";

export type AskInput<T> = { kind: AiKind; model: AiModel; system: string; prompt: string; json?: ZodType<T> };
export type AskOutput<T> = { text: string; data: T | undefined };

type ProviderRequest = { model: AiModel; system: string; prompt: string };
type ProviderResult = { text: string; inputTokens?: number | null; outputTokens?: number | null; costUsd?: number | null };
export type Provider = (req: ProviderRequest) => Promise<ProviderResult>;
type RunLog = { kind: AiKind; model: AiModel; inputTokens?: number | null; outputTokens?: number | null; costUsd?: number | null; outputMd: string };

/** Error con mensaje listo para mostrarle al usuario (castellano). */
export class AiError extends Error {
  constructor(message: string, readonly transient = false, readonly code: "limit" | "auth" | "invalid" | "other" = "other") {
    super(message);
    this.name = "AiError";
  }
}

export const TIMEOUT_MS = 120_000;
const LIMIT_RE = /usage limit|hit your limit|limit reached|limit will reset|out of extra usage|rate.?limit|quota/i;
const AUTH_RE = /invalid (api key|token|x-api-key)|authentication|not logged in|unauthori[sz]ed|oauth token|\b401\b|please run \/login/i;
const TRANSIENT_RE = /overloaded|\b5\d\d\b|econnreset|etimedout|eai_again|socket hang up|temporar|timed? ?out|fetch failed/i;

export const MSG_LIMIT = "Se agotó el límite de uso de tu suscripción de Claude. Se libera solo en unas horas; probá más tarde.";
export const MSG_AUTH = "El token de Claude no es válido o venció. Generá uno nuevo con `claude setup-token` y cargalo con `agenda ia`.";

// ---------- hooks de test ----------
let providerOverride: Provider | null | undefined; // undefined = autodetectar
let runLogger: ((r: RunLog) => Promise<void>) | undefined;
export const _testing = {
  setProvider(p: Provider | null | undefined) { providerOverride = p; },
  setRunLogger(l: ((r: RunLog) => Promise<void>) | undefined) { runLogger = l; },
};

// ---------- proveedores ----------
function findClaudeBin(): string {
  const candidates = [
    process.env.CLAUDE_BIN,
    path.join(process.cwd(), "node_modules/.bin/claude"),
    "/opt/agenda/app/node_modules/.bin/claude",
  ].filter((x): x is string => Boolean(x));
  return candidates.find((c) => existsSync(c)) ?? "claude";
}

export function parseCliOutput(stdout: string): ProviderResult {
  let j: Record<string, unknown>;
  try { j = JSON.parse(stdout); } catch { throw new AiError("La IA devolvió una salida ilegible.", true); }
  if (Array.isArray(j)) j = (j.find((x) => (x as { type?: string })?.type === "result") ?? {}) as Record<string, unknown>;
  const result = typeof j.result === "string" ? j.result : "";
  if (j.is_error === true) {
    if (LIMIT_RE.test(result)) throw new AiError(MSG_LIMIT, false, "limit");
    if (AUTH_RE.test(result)) throw new AiError(MSG_AUTH, false, "auth");
    throw new AiError(`La IA devolvió un error: ${result.slice(0, 200) || "desconocido"}`, TRANSIENT_RE.test(result));
  }
  const usage = (j.usage ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    text: result,
    inputTokens: n(usage.input_tokens),
    outputTokens: n(usage.output_tokens),
    costUsd: n(j.total_cost_usd),
  };
}

const cliProvider: Provider = ({ model, system, prompt }) =>
  new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY; // que el CLI use la suscripción y no facture por API
    env.HOME ||= "/var/lib/agenda";
    const args = [
      "-p", "--output-format", "json", "--model", model,
      "--tools", "", "--system-prompt", system,
      "--no-session-persistence", "--setting-sources", "",
    ];
    const child = execFile(findClaudeBin(), args, { env, timeout: TIMEOUT_MS, killSignal: "SIGKILL", maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      const out = String(stdout ?? "");
      if (out.trim()) {
        try { return resolve(parseCliOutput(out)); } catch (e) {
          if (e instanceof AiError) return reject(e);
        }
      }
      if (err) {
        const e = err as NodeJS.ErrnoException & { killed?: boolean };
        if (e.code === "ENOENT") return reject(new AiError("No se encontró el CLI de Claude (npm ci en /opt/agenda/app).", false));
        if (e.killed) return reject(new AiError("La IA tardó demasiado en responder.", true));
        const msg = `${stderr ?? ""} ${e.message}`;
        if (LIMIT_RE.test(msg)) return reject(new AiError(MSG_LIMIT, false, "limit"));
        if (AUTH_RE.test(msg)) return reject(new AiError(MSG_AUTH, false, "auth"));
        return reject(new AiError(`Falló el CLI de Claude: ${String(stderr || e.message).slice(0, 200)}`, true));
      }
      reject(new AiError("La IA devolvió una respuesta vacía.", true));
    });
    child.stdin?.on("error", () => {});
    child.stdin?.end(prompt);
  });

const API_MODELS: Record<AiModel, string> = {
  haiku: process.env.AI_MODEL_HAIKU || "claude-haiku-4-5",
  sonnet: process.env.AI_MODEL_SONNET || "claude-sonnet-4-5",
};

const apiProvider: Provider = async ({ model, system, prompt }) => {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: ctl.signal,
      headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY ?? "", "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: API_MODELS[model], max_tokens: 2048, system, messages: [{ role: "user", content: prompt }] }),
    });
    const body = (await res.json().catch(() => ({}))) as { content?: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number }; error?: { message?: string } };
    if (!res.ok) {
      const m = body.error?.message ?? `HTTP ${res.status}`;
      if (res.status === 429 || LIMIT_RE.test(m)) throw new AiError(MSG_LIMIT, false, "limit");
      if (res.status === 401 || res.status === 403) throw new AiError("La ANTHROPIC_API_KEY no es válida.", false, "auth");
      throw new AiError(`Error de la API de Anthropic: ${m.slice(0, 200)}`, res.status >= 500);
    }
    const text = (body.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
    return { text, inputTokens: body.usage?.input_tokens ?? null, outputTokens: body.usage?.output_tokens ?? null };
  } catch (e) {
    if (e instanceof AiError) throw e;
    throw new AiError("No se pudo conectar con la API de Anthropic.", true);
  } finally {
    clearTimeout(t);
  }
};

function resolveProvider(): Provider | null {
  if (providerOverride !== undefined) return providerOverride;
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN?.trim()) return cliProvider;
  if (process.env.ANTHROPIC_API_KEY?.trim()) return apiProvider;
  return null;
}

export const aiConfigured = () => resolveProvider() !== null;

// ---------- JSON ----------
/** Saca el primer objeto/array JSON balanceado de un texto (tolera ```json y texto alrededor). */
export function extractJson(text: string): unknown {
  const s = text.trim();
  try { return JSON.parse(s); } catch { /* sigue */ }
  for (let start = 0; start < s.length; start++) {
    const open = s[start];
    if (open !== "{" && open !== "[") continue;
    const close = open === "{" ? "}" : "]";
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < s.length; i++) {
      const c = s[i];
      if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === open) depth++;
      else if (c === close && --depth === 0) {
        try { return JSON.parse(s.slice(start, i + 1)); } catch { break; }
      }
    }
  }
  throw new AiError("La IA no devolvió un JSON válido.", false, "invalid");
}

export function parseJsonWith<T>(text: string, schema: ZodType<T>): T {
  const r = schema.safeParse(extractJson(text));
  if (!r.success) throw new AiError("La IA devolvió datos con formato inesperado.", false, "invalid");
  return r.data;
}

// ---------- registro ----------
async function logRun(r: RunLog) {
  try {
    if (runLogger) return await runLogger(r);
    const [{ db }, { aiRuns }] = await Promise.all([import("@/db"), import("@/db/schema")]);
    await db.insert(aiRuns).values({ kind: r.kind, model: r.model, inputTokens: r.inputTokens ?? null, outputTokens: r.outputTokens ?? null, costUsd: r.costUsd ?? null, outputMd: r.outputMd.slice(0, 20000) });
  } catch (e) {
    console.error("[ai] no se pudo registrar en ai_runs:", e instanceof Error ? e.message : e);
  }
}

// ---------- API pública ----------
/**
 * Devuelve null si no hay proveedor configurado. Si falla, lanza AiError con mensaje en castellano.
 * Un reintento solo ante errores pasajeros; el límite de uso y la autenticación no se reintentan.
 */
export async function ask<T = never>(input: AskInput<T>): Promise<AskOutput<T> | null> {
  const provider = resolveProvider();
  if (!provider) return null;
  const req = { model: input.model, system: input.system, prompt: input.prompt };
  let res: ProviderResult | undefined;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2 && !res; attempt++) {
    try {
      res = await provider(req);
    } catch (e) {
      lastErr = e;
      const transient = e instanceof AiError ? e.transient : true;
      if (!transient) break;
    }
  }
  if (!res) {
    const err = lastErr instanceof AiError ? lastErr : new AiError("Falló la llamada a la IA.", true);
    await logRun({ kind: input.kind, model: input.model, outputMd: `ERROR: ${err.message}` });
    throw err;
  }
  await logRun({ kind: input.kind, model: input.model, inputTokens: res.inputTokens, outputTokens: res.outputTokens, costUsd: res.costUsd, outputMd: res.text });
  if (!input.json) return { text: res.text, data: undefined };
  return { text: res.text, data: parseJsonWith(res.text, input.json) };
}
