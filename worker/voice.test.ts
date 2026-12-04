import { describe, expect, it, vi, beforeEach } from "vitest";

const calls: { cmd: string; args: string[]; opts: Record<string, unknown> }[] = [];
vi.mock("node:child_process", () => ({
  execFile: (cmd: string, args: string[], opts: Record<string, unknown>, cb: (e: Error | null, so: string, se: string) => void) => {
    calls.push({ cmd, args, opts });
    cb(null, cmd === "ffmpeg" ? "" : "[00:00:00.000 --> 00:00:03.000]   Hola, mañana  visito\n la panadería \n[BLANK_AUDIO]\n", "");
  },
}));

import { ffmpegArgs, parseTranscript, transcribeBuffer, whisperArgs, WHISPER_TIMEOUT_MS } from "./voice";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

describe("parseTranscript", () => {
  it("une líneas, saca timestamps y marcas de ruido", () => {
    expect(parseTranscript(" [00:00:00.000 --> 00:00:03.000]   Hola,  mañana\n\n(música)\n visito la panadería \n[BLANK_AUDIO]\n")).toBe("Hola, mañana visito la panadería");
  });
  it("solo ruido → vacío", () => {
    expect(parseTranscript("[BLANK_AUDIO]\n[Música]\n")).toBe("");
    expect(parseTranscript("")).toBe("");
  });
  it("no borra paréntesis dentro de una frase", () => {
    expect(parseTranscript("Llamar al (cliente) mañana")).toBe("Llamar al (cliente) mañana");
  });
});

describe("comandos", () => {
  it("ffmpeg: WAV 16 kHz mono", () => {
    const a = ffmpegArgs("/a/in.oga", "/a/out.wav");
    expect(a).toEqual(expect.arrayContaining(["-ar", "16000", "-ac", "1", "-i", "/a/in.oga"]));
    expect(a[a.length - 1]).toBe("/a/out.wav");
  });
  it("whisper: modelo, wav, idioma es, sin timestamps", () => {
    const a = whisperArgs("/opt/whisper/models/ggml-small.bin", "/a/out.wav");
    expect(a).toEqual(["-m", "/opt/whisper/models/ggml-small.bin", "-f", "/a/out.wav", "-l", "es", "-t", "2", "-nt", "-np"]);
  });
});

describe("transcribeBuffer", () => {
  beforeEach(() => { calls.length = 0; });
  it("usa execFile sin shell, con timeout de 3 min, y borra el audio", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "audio-"));
    process.env.AUDIO_DIR = dir;
    const text = await transcribeBuffer(Buffer.from("x"), "abc", "oga", { bin: "/opt/whisper/bin/whisper-cli", model: "/m.bin" });
    expect(text).toBe("Hola, mañana visito la panadería");
    expect(calls.map((c) => c.cmd)).toEqual(["ffmpeg", "/opt/whisper/bin/whisper-cli"]);
    expect(calls.every((c) => c.opts.shell === undefined)).toBe(true);
    expect(calls[1].opts.timeout).toBe(WHISPER_TIMEOUT_MS);
    expect(WHISPER_TIMEOUT_MS).toBe(180_000);
    expect(existsSync(path.join(dir, "abc.oga"))).toBe(false);
    expect(existsSync(path.join(dir, "abc.wav"))).toBe(false);
  });
});
