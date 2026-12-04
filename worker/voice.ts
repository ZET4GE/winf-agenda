// Notas de voz: ffmpeg → WAV 16 kHz mono → whisper.cpp (CPU). Todo con execFile (sin shell).
import { execFile } from "node:child_process";
import { access, mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const MAX_AUDIO_BYTES = 20 * 1024 * 1024; // límite de getFile de la Bot API
export const WHISPER_TIMEOUT_MS = 3 * 60_000;
export const FFMPEG_TIMEOUT_MS = 60_000;
export const NOT_INSTALLED_MSG = "Las notas de voz no están activadas: corré `agenda voz` en el servidor";

export const audioDir = () => process.env.AUDIO_DIR?.trim() || path.join(process.env.HOME || "/var/lib/agenda", "audio");

/** Argumentos de ffmpeg: cualquier formato de Telegram → WAV PCM 16 kHz mono. */
export function ffmpegArgs(input: string, output: string): string[] {
  return ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", input, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", output];
}

/** Argumentos de whisper-cli: sin timestamps (-nt) ni logs (-np), idioma es; el texto sale por stdout. */
export function whisperArgs(model: string, wav: string, opts: { lang?: string; threads?: number } = {}): string[] {
  return ["-m", model, "-f", wav, "-l", opts.lang ?? "es", "-t", String(opts.threads ?? 2), "-nt", "-np"];
}

// Marcas que whisper emite cuando no hay voz: [BLANK_AUDIO], [Música], (silencio)…
const NOISE = /^[\[(][^\])]{1,40}[\])]$/;

/** Limpia la salida de whisper-cli: une líneas, saca marcas de ruido y espacios repetidos. */
export function parseTranscript(stdout: string): string {
  return stdout
    .split(/\r?\n/)
    .map((l) => l.replace(/\[\d{2}:\d{2}:\d{2}\.\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}\.\d{3}\]/g, "").trim())
    .filter((l) => l && !NOISE.test(l))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

type RunResult = { stdout: string; stderr: string };
function run(cmd: string, args: string[], timeout: number): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout, killSignal: "SIGKILL", maxBuffer: 8 * 1024 * 1024, encoding: "utf8" }, (err, stdout, stderr) => {
      if (err) {
        const killed = (err as NodeJS.ErrnoException & { killed?: boolean }).killed;
        reject(new Error(killed ? `${path.basename(cmd)} superó el tiempo máximo` : `${path.basename(cmd)} falló: ${(stderr || err.message).toString().slice(0, 300)}`));
      } else resolve({ stdout, stderr });
    });
  });
}

/** Devuelve { bin, model } si whisper está instalado y accesible; si no, null. */
export async function whisperConfig(): Promise<{ bin: string; model: string } | null> {
  const bin = process.env.WHISPER_BIN?.trim();
  const model = process.env.WHISPER_MODEL?.trim();
  if (!bin || !model) return null;
  try { await access(bin); await access(model); } catch { return null; }
  return { bin, model };
}

// Cola: de a una transcripción por vez (2 vCPU / 2 GB no soportan dos whisper en paralelo)
let chain: Promise<unknown> = Promise.resolve();
export function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const p = chain.then(job, job);
  chain = p.catch(() => {});
  return p;
}

/** Guarda el audio, lo convierte, transcribe y borra los archivos pase lo que pase. */
export function transcribeBuffer(data: Buffer, id: string, ext: string, cfg: { bin: string; model: string }): Promise<string> {
  return enqueue(async () => {
    const dir = audioDir();
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const safeExt = ext.replace(/[^a-z0-9]/gi, "").slice(0, 5) || "ogg";
    const src = path.join(dir, `${id}.${safeExt}`);
    const wav = path.join(dir, `${id}.wav`);
    try {
      await writeFile(src, data, { mode: 0o600 });
      await run("ffmpeg", ffmpegArgs(src, wav), FFMPEG_TIMEOUT_MS);
      const { stdout } = await run(cfg.bin, whisperArgs(cfg.model, wav), WHISPER_TIMEOUT_MS);
      return parseTranscript(stdout);
    } finally {
      await Promise.all([unlink(src), unlink(wav)].map((p) => p.catch(() => {})));
    }
  });
}
