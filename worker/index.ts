// Worker de Telegram (long polling, nunca webhook) + scheduler de recordatorios y resumen diario.
import { randomUUID } from "node:crypto";
import { Bot, InlineKeyboard, type Context } from "grammy";
import { and, asc, eq, ilike, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { getToday, getTodayEvents, listTasks, listKrsWithPace } from "@/db/queries";
import { googleHasUnsyncedTasks, googleNeedsFirstSync, runGoogleSync } from "@/lib/google/sync";
import { inboxItems, interactions, jobRuns, keyResults, krCheckins, prospects, reminders, tasks } from "@/db/schema";
import { fmtDate, nowTz, todayStr } from "@/lib/dates";
import { format, getISODay, getISOWeek, getISOWeekYear } from "date-fns";
import { aiConfigured, AiError } from "@/lib/ai/cerebro";
import { applyInboxProposal, describeProposal, findProspect, triageInbox } from "@/lib/ai/inbox";
import { dailyDigestAi, nextStepsAi, weeklyReviewAi, type NextStep } from "@/lib/ai/jobs";
import { NOT_INSTALLED_MSG, MAX_AUDIO_BYTES, transcribeBuffer, whisperConfig } from "./voice";
import { chatAccess, escapeHtml as h, escapeLike, parseTaskInput, tomorrowAt9, truncate } from "./parse";

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const allowedEnv = process.env.TELEGRAM_ALLOWED_CHAT_ID;
if (!token) {
  console.log("[worker] TELEGRAM_BOT_TOKEN vacío: nada que hacer (corré `agenda telegram`).");
  process.exit(0);
}
const bot = new Bot(token);
const allowedChat = () => (allowedEnv ?? "").trim();
const log = (...a: unknown[]) => console.log(new Date().toISOString(), "[worker]", ...a);

type Kb = InlineKeyboard;
const HTML = { parse_mode: "HTML" as const };
const MAX_TEXT = 3800;

// ---------- control de acceso ----------
bot.use(async (ctx, next) => {
  const chatId = ctx.chat?.id;
  if (chatId === undefined) return;
  const access = chatAccess(chatId, allowedEnv);
  if (access === "allowed") return next();
  if (ctx.message) await ctx.reply(`Tu chat_id es ${chatId}`);
});

// ---------- helpers de formato ----------
const taskLine = (t: { title: string; dueDate: string | null }) =>
  `• ${h(t.title)}${t.dueDate ? ` <i>(${fmtDate(t.dueDate, "dd/MM")})</i>` : ""}`;

function prospectLine(p: { company: string; city: string | null; nextAction: string | null; nextActionAt: Date | null; phone: string | null }, withPhone = true) {
  const parts = [`<b>${h(p.company)}</b>`];
  if (p.city) parts.push(h(p.city));
  let s = `• ${parts.join(" · ")}`;
  if (p.nextAction) s += `\n   ${h(p.nextAction)}${p.nextActionAt ? ` (${fmtDate(p.nextActionAt, "dd/MM")})` : ""}`;
  if (withPhone && p.phone) s += `\n   ${h(p.phone)}`;
  return s;
}

function doneKeyboard(list: { id: string; title: string }[]): Kb {
  const kb = new InlineKeyboard();
  for (const t of list.slice(0, 15)) kb.text(`✅ ${truncate(t.title, 40)}`, `td:${t.id}`).row();
  return kb;
}

async function buildToday(withKr: boolean): Promise<{ text: string; kb: Kb; data: Awaited<ReturnType<typeof getToday>> }> {
  const [d, events] = await Promise.all([getToday(), getTodayEvents()]);
  const blocks: string[] = [`<b>Hoy ${fmtDate(d.date, "dd/MM")}</b>`];
  if (events.length) blocks.push(`<b>Agenda de hoy</b>\n${events.map((e) => `• ${e.allDay ? "todo el día" : fmtDate(e.startAt, "HH:mm")} ${h(e.title)}`).join("\n")}`);
  if (d.overdue.length) blocks.push(`<b>Vencidas</b>\n${d.overdue.map(taskLine).join("\n")}`);
  if (d.dueToday.length) blocks.push(`<b>Para hoy</b>\n${d.dueToday.map(taskLine).join("\n")}`);
  if (d.prospectsDue.length) blocks.push(`<b>Prospectos con acción</b>\n${d.prospectsDue.map((p) => prospectLine(p)).join("\n")}`);
  if (!d.overdue.length && !d.dueToday.length && !d.prospectsDue.length) blocks.push("Nada pendiente para hoy.");
  if (d.inboxNew) blocks.push(`Bandeja: ${d.inboxNew} sin procesar`);
  if (withKr) {
    const kr = d.krs.find((k) => k.behind);
    if (kr) blocks.push(`<b>KR atrasado</b>\n${h(kr.title)} — ${kr.currentValue}/${kr.targetValue} ${h(kr.unit)} (${Math.round(kr.progress * 100)}% vs ${Math.round(kr.expected * 100)}% esperado)`);
  }
  return { text: truncate(blocks.join("\n\n"), MAX_TEXT), kb: doneKeyboard([...d.overdue, ...d.dueToday]), data: d };
}

async function markTaskDone(id: string) {
  const r = await db.update(tasks).set({ status: "done", completedAt: new Date() })
    .where(and(eq(tasks.id, id), inArray(tasks.status, ["todo", "doing", "waiting"]))).returning({ title: tasks.title });
  return r[0]?.title ?? null;
}

/** Quita de la botonera del mensaje el botón con ese callback data. */
async function removeButton(ctx: Context, data: string) {
  const kb = ctx.callbackQuery?.message && "reply_markup" in ctx.callbackQuery.message ? ctx.callbackQuery.message.reply_markup : undefined;
  if (!kb) return;
  const rows = kb.inline_keyboard.map((r) => r.filter((b) => !("callback_data" in b) || b.callback_data !== data)).filter((r) => r.length);
  await ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: rows } }).catch(() => {});
}

// ---------- comandos ----------
const HELP = [
  "<b>WINF Agenda</b>",
  "Texto libre o nota de voz → bandeja de entrada",
  "/hoy — vencidas, de hoy y prospectos",
  "/t &lt;texto&gt; [hoy|mañana|dd/mm] — tarea directa",
  "/p — prospectos con acción vencida u hoy",
  "/v &lt;empresa&gt; &lt;resumen&gt; — registrar visita",
  "/hecho — completar tareas abiertas",
  "/kr — KRs con botón +1",
  "/siguiente &lt;texto&gt; — la IA propone próximos pasos",
  "/ayuda — esta ayuda",
].join("\n");

bot.command("start", (ctx) => ctx.reply(HELP, HTML));
bot.command("ayuda", (ctx) => ctx.reply(HELP, HTML));

bot.command("hoy", async (ctx) => {
  const { text, kb } = await buildToday(false);
  await ctx.reply(text, { ...HTML, reply_markup: kb });
});

bot.command("t", async (ctx) => {
  const r = parseTaskInput(ctx.match, todayStr());
  if ("error" in r) return ctx.reply(`${r.error}\nUso: /t llamar a Juan mañana`);
  await db.insert(tasks).values({ title: r.title.slice(0, 300), dueDate: r.dueDate, priority: 2, area: "comercial" });
  await ctx.reply(`Tarea creada: ${h(r.title)}${r.dueDate ? ` — vence ${fmtDate(r.dueDate, "dd/MM")}` : ""}`, HTML);
});

bot.command("p", async (ctx) => {
  const d = await getToday();
  if (!d.prospectsDue.length) return ctx.reply("Ningún prospecto con acción para hoy.");
  await ctx.reply(truncate(`<b>Prospectos</b>\n${d.prospectsDue.map((p) => prospectLine(p)).join("\n")}`, MAX_TEXT), HTML);
});

// /v <empresa> <resumen>: se toma el prefijo más largo de palabras que matchea una empresa.
const pendingVisits = new Map<string, { summary: string; at: number }>();
async function logVisit(prospectId: string, summary: string) {
  const [p] = await db.select({ company: prospects.company }).from(prospects).where(eq(prospects.id, prospectId));
  if (!p) return null;
  await db.insert(interactions).values({ prospectId, kind: "visit", summary: summary.slice(0, 5000) });
  return p.company;
}
bot.command("v", async (ctx) => {
  const words = ctx.match.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return ctx.reply("Uso: /v <empresa> <resumen>\nEj: /v Panadería López quiere cotización");
  for (let k = Math.min(words.length - 1, 6); k >= 1; k--) {
    const q = words.slice(0, k).join(" ");
    const found = await db.select({ id: prospects.id, company: prospects.company, city: prospects.city }).from(prospects)
      .where(ilike(prospects.company, `%${escapeLike(q)}%`)).orderBy(asc(prospects.company)).limit(8);
    if (!found.length) continue;
    const summary = words.slice(k).join(" ");
    const exact = found.filter((f) => f.company.toLowerCase() === q.toLowerCase());
    const pick = found.length === 1 ? found[0] : exact.length === 1 ? exact[0] : null;
    if (pick) {
      const company = await logVisit(pick.id, summary);
      return ctx.reply(`Visita registrada en <b>${h(company ?? pick.company)}</b>: ${h(summary)}`, HTML);
    }
    const tk = Math.random().toString(36).slice(2, 10);
    pendingVisits.set(tk, { summary, at: Date.now() });
    const kb = new InlineKeyboard();
    for (const f of found) kb.text(f.city ? `${f.company} (${f.city})` : f.company, `vs:${tk}:${f.id}`).row();
    return ctx.reply("Hay varias coincidencias, elegí una:", { reply_markup: kb });
  }
  await ctx.reply(`No encontré una empresa que empiece como “${words[0]}…”.`);
});

bot.command("hecho", async (ctx) => {
  const open = await listTasks({ status: ["todo", "doing", "waiting"] });
  if (!open.length) return ctx.reply("No hay tareas abiertas.");
  await ctx.reply("Tocá la tarea para completarla:", { reply_markup: doneKeyboard(open) });
});

bot.command("kr", async (ctx) => {
  const krs = await listKrsWithPace({ onlyActiveGoals: true });
  if (!krs.length) return ctx.reply("No hay KRs activos.");
  const kb = new InlineKeyboard();
  const lines = krs.slice(0, 15).map((k) => {
    kb.text(`+1 ${truncate(k.title, 40)}`, `kr:${k.id}`).row();
    return `• ${h(k.title)}: ${k.currentValue}/${k.targetValue} ${h(k.unit)}${k.behind ? " ⚠️ atrasado" : ""}`;
  });
  await ctx.reply(truncate(`<b>KRs</b>\n${lines.join("\n")}`, MAX_TEXT), { ...HTML, reply_markup: kb });
});

// /siguiente <texto>: Sonnet propone 1–3 próximos pasos; un botón los crea como tareas
const pendingSteps = new Map<string, { steps: NextStep[]; at: number }>();
bot.command("siguiente", async (ctx) => {
  const text = ctx.match.trim();
  if (!text) return ctx.reply("Uso: /siguiente <situación>\nEj: /siguiente Panadería López pidió presupuesto de cámaras");
  if (!aiConfigured()) return ctx.reply("La IA no está configurada (corré `agenda ia` en el CT).");
  const wait = await ctx.reply("Pensando…");
  const chatId = wait.chat.id, msgId = wait.message_id;
  void (async () => {
    try {
      const steps = await nextStepsAi(text.slice(0, 2000));
      if (!steps) return void bot.api.editMessageText(chatId, msgId, "La IA no está configurada.").catch(() => {});
      const tk = Math.random().toString(36).slice(2, 10);
      pendingSteps.set(tk, { steps, at: Date.now() });
      const lines = steps.map((x, i) => `${i + 1}. ${h(x.title)}${x.dueDate ? ` <i>(${fmtDate(x.dueDate, "dd/MM")})</i>` : ""}`);
      await bot.api.editMessageText(chatId, msgId, `<b>Próximos pasos</b>\n${lines.join("\n")}`, { ...HTML, reply_markup: new InlineKeyboard().text("Crear como tareas", `sg:${tk}`) });
    } catch (e) {
      const msg = e instanceof AiError ? e.message : "No pude consultar a la IA.";
      await bot.api.editMessageText(chatId, msgId, h(msg)).catch(() => {});
    }
  })();
});

// ---------- texto libre y notas de voz → bandeja ----------
type NewItem = { source: "telegram" | "voice"; rawText: string; transcript?: string; telegramMessageId: number };
async function captureInbox(ctx: Context, item: NewItem) {
  const [row] = await db.insert(inboxItems).values(item).returning({ id: inboxItems.id });
  const kb = new InlineKeyboard().text("Hacer tarea", `ib:t:${row.id}`).text("Descartar", `ib:x:${row.id}`);
  const sent = await ctx.reply(aiConfigured() ? "Anotado, clasificando…" : "Anotado en la bandeja", { reply_markup: kb });
  if (!aiConfigured()) return;
  // Triage en segundo plano: no bloquea la recepción de otros mensajes
  const chatId = sent.chat.id, msgId = sent.message_id;
  void (async () => {
    const p = await triageInbox(row.id);
    if (!p) { await bot.api.editMessageText(chatId, msgId, "Anotado en la bandeja", { reply_markup: kb }).catch(() => {}); return; }
    const pk = new InlineKeyboard().text("Confirmar", `ia:ok:${row.id}`).text("Solo nota", `ia:note:${row.id}`).text("Descartar", `ia:no:${row.id}`);
    await bot.api.editMessageText(chatId, msgId, `<b>Propuesta</b>\n${h(describeProposal(p, todayStr()))}`, { ...HTML, reply_markup: pk }).catch(() => {});
  })();
}

bot.on("message:text", async (ctx) => {
  const text = ctx.message.text.trim();
  if (text.startsWith("/")) return ctx.reply("Comando desconocido. /ayuda");
  await captureInbox(ctx, { source: "telegram", rawText: text.slice(0, 5000), telegramMessageId: ctx.message.message_id });
});

bot.on(["message:voice", "message:audio"], async (ctx) => {
  const media = ctx.message.voice ?? ctx.message.audio!;
  const cfg = await whisperConfig();
  if (!cfg) return ctx.reply(NOT_INSTALLED_MSG);
  if ((media.file_size ?? 0) > MAX_AUDIO_BYTES) return ctx.reply("El audio pesa más de 20 MB: mandá uno más corto.");
  const wait = await ctx.reply("Transcribiendo…");
  try {
    const file = await ctx.api.getFile(media.file_id);
    if (!file.file_path) throw new Error("Telegram no devolvió file_path");
    const res = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`);
    if (!res.ok) throw new Error(`descarga ${res.status}`);
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length > MAX_AUDIO_BYTES) throw new Error("audio demasiado grande");
    const ext = file.file_path.split(".").pop() ?? "ogg";
    const text = await transcribeBuffer(data, randomUUID(), ext, cfg);
    if (!text) return void bot.api.editMessageText(wait.chat.id, wait.message_id, "No se entendió nada en el audio.").catch(() => {});
    await bot.api.editMessageText(wait.chat.id, wait.message_id, `🎙️ ${h(text)}`, HTML).catch(() => {});
    await captureInbox(ctx, { source: "voice", rawText: text.slice(0, 5000), transcript: text.slice(0, 5000), telegramMessageId: ctx.message.message_id });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    log("nota de voz falló:", msg);
    await bot.api.editMessageText(wait.chat.id, wait.message_id, msg.includes("tiempo máximo") ? "La transcripción tardó más de 3 minutos y se canceló." : "No pude transcribir el audio.").catch(() => {});
  }
});

// ---------- botones ----------
bot.on("callback_query:data", async (ctx) => {
  const data = ctx.callbackQuery.data;
  const [kind, a, b] = data.split(":");
  const answer = (t: string) => ctx.answerCallbackQuery({ text: t });
  const uuidRe = /^[0-9a-f-]{36}$/i;

  if (kind === "td" && uuidRe.test(a)) {
    const title = await markTaskDone(a);
    await answer(title ? "Hecho ✅" : "Ya estaba cerrada");
    return removeButton(ctx, data);
  }
  if (kind === "ib" && uuidRe.test(b ?? "")) {
    const [item] = await db.update(inboxItems).set({ status: a === "t" ? "done" : "discarded", processedAt: new Date() })
      .where(and(eq(inboxItems.id, b), inArray(inboxItems.status, ["new", "proposed"]))).returning();
    if (!item) { await answer("Ya procesado"); return ctx.editMessageReplyMarkup({ reply_markup: undefined }).catch(() => {}); }
    if (a === "t") {
      await db.insert(tasks).values({ title: (item.rawText ?? "(sin texto)").slice(0, 300), priority: 2, area: "comercial" });
      await answer("Tarea creada");
      return ctx.editMessageText("Tarea creada ✅").catch(() => {});
    }
    await answer("Descartado");
    return ctx.editMessageText("Descartado").catch(() => {});
  }
  if (kind === "ia" && uuidRe.test(b ?? "")) {
    if (a === "no") {
      const r = await db.update(inboxItems).set({ status: "discarded", processedAt: new Date() })
        .where(and(eq(inboxItems.id, b), inArray(inboxItems.status, ["new", "proposed"]))).returning({ id: inboxItems.id });
      await answer(r.length ? "Descartado" : "Ya procesado");
      return ctx.editMessageText(r.length ? "Descartado" : "Ya procesado").catch(() => {});
    }
    const r = await applyInboxProposal(b, a === "ok" ? "confirm" : "note");
    await answer(r.ok ? "Listo" : r.error);
    return ctx.editMessageText(r.ok ? `${h(r.message)} ✅` : h(r.error), HTML).catch(() => {});
  }
  if (kind === "sg") {
    const pv = pendingSteps.get(a);
    if (!pv) { await answer("Expiró, repetí /siguiente"); return; }
    pendingSteps.delete(a);
    for (const st of pv.steps) {
      const pr = await findProspect(st.prospectCompany);
      await db.insert(tasks).values({ title: st.title.slice(0, 300), dueDate: st.dueDate ?? null, priority: st.priority ?? 2, area: "comercial", prospectId: pr?.id ?? null });
    }
    await answer(`${pv.steps.length} tarea(s) creada(s)`);
    return ctx.editMessageText(`${pv.steps.length} tarea(s) creada(s) ✅`).catch(() => {});
  }
  if (kind === "vs" && uuidRe.test(b ?? "")) {
    const pv = pendingVisits.get(a);
    if (!pv) { await answer("Expiró, repetí /v"); return; }
    pendingVisits.delete(a);
    const company = await logVisit(b, pv.summary);
    await answer("Visita registrada");
    return ctx.editMessageText(`Visita registrada en <b>${h(company ?? "?")}</b>: ${h(pv.summary)}`, HTML).catch(() => {});
  }
  if (kind === "kr" && uuidRe.test(a)) {
    const nv = await db.transaction(async (tx) => {
      const [k] = await tx.update(keyResults).set({ currentValue: sql`${keyResults.currentValue} + 1`, updatedAt: new Date() })
        .where(eq(keyResults.id, a)).returning({ v: keyResults.currentValue, t: keyResults.targetValue, title: keyResults.title });
      if (k) await tx.insert(krCheckins).values({ keyResultId: a, value: k.v, note: "Telegram +1" });
      return k;
    });
    return answer(nv ? `${truncate(nv.title, 30)}: ${nv.v}/${nv.t}` : "KR no encontrado");
  }
  if (kind === "rm" && uuidRe.test(b ?? "")) {
    const [r] = await db.select().from(reminders).where(eq(reminders.id, b));
    if (!r) return answer("Recordatorio no encontrado");
    if (a === "d") {
      if (r.taskId) await markTaskDone(r.taskId);
      await answer("Hecho ✅");
      return ctx.editMessageReplyMarkup({ reply_markup: undefined }).catch(() => {});
    }
    const when = a === "h" ? new Date(Date.now() + 3600_000) : tomorrowAt9(todayStr());
    await db.update(reminders).set({ remindAt: when, status: "pending", sentAt: null, error: null }).where(eq(reminders.id, b));
    await answer(a === "h" ? "Te aviso en 1 hora" : "Te aviso mañana 09:00");
    return ctx.editMessageReplyMarkup({ reply_markup: undefined }).catch(() => {});
  }
  await answer("Acción desconocida");
});

bot.catch((e) => log("error de handler:", e.error instanceof Error ? e.error.message : e.error));

// ---------- scheduler ----------
async function recordJob(job: string, status: "ok" | "error", detail: unknown, error?: string) {
  await db.insert(jobRuns).values({ job, status, finishedAt: new Date(), detail: detail as object, error: error ?? null });
}

let ticking = false;
async function sendReminders() {
  const chat = allowedChat();
  if (!chat) return;
  const due = await db.select({ id: reminders.id }).from(reminders)
    .where(and(eq(reminders.status, "pending"), eq(reminders.channel, "telegram"), sql`${reminders.remindAt} <= now()`))
    .orderBy(asc(reminders.remindAt)).limit(20);
  if (!due.length) return;
  let sent = 0;
  const errors: string[] = [];
  for (const { id } of due) {
    // Reclamo atómico: si otro tick/proceso ya lo tomó, no devuelve fila
    const [r] = await db.update(reminders).set({ status: "sending" })
      .where(and(eq(reminders.id, id), eq(reminders.status, "pending"))).returning();
    if (!r) continue;
    try {
      let ctxLine = "";
      if (r.taskId) {
        const [t] = await db.select({ title: tasks.title }).from(tasks).where(eq(tasks.id, r.taskId));
        if (t) ctxLine = `\nTarea: ${h(t.title)}`;
      } else if (r.prospectId) {
        const [p] = await db.select({ c: prospects.company }).from(prospects).where(eq(prospects.id, r.prospectId));
        if (p) ctxLine = `\nProspecto: ${h(p.c)}`;
      }
      const kb = new InlineKeyboard().text("✅ Hecho", `rm:d:${r.id}`).text("+1h", `rm:h:${r.id}`).text("Mañana", `rm:m:${r.id}`);
      await bot.api.sendMessage(chat, `⏰ ${h(r.message)}${ctxLine}`, { ...HTML, reply_markup: kb });
      await db.update(reminders).set({ status: "sent", sentAt: new Date() }).where(eq(reminders.id, r.id));
      sent++;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      errors.push(`${r.id}: ${msg}`);
      await db.update(reminders).set({ status: "error", error: msg.slice(0, 500) }).where(eq(reminders.id, r.id));
    }
  }
  if (sent || errors.length) {
    await recordJob("reminders", errors.length ? "error" : "ok", { sent, errors: errors.length }, errors.join("; ") || undefined);
    log(`recordatorios: ${sent} enviados, ${errors.length} con error`);
  }
}

/** HTML de Telegram; si lo rechaza por etiquetas mal cerradas, reintenta en texto plano. */
async function sendHtml(chat: string, text: string, kb?: Kb) {
  try { await bot.api.sendMessage(chat, text, { ...HTML, reply_markup: kb }); }
  catch { await bot.api.sendMessage(chat, text.replace(/<\/?(b|i|code)>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"), { reply_markup: kb }); }
}

async function weeklyReview() {
  const chat = allowedChat();
  if (!chat || !aiConfigured()) return;
  const now = nowTz();
  const hhmm = format(now, "HH:mm");
  if (getISODay(now) !== 7 || hhmm < "20:00" || hhmm > "23:30") return;
  const week = `${getISOWeekYear(now)}-W${String(getISOWeek(now)).padStart(2, "0")}`;
  const claimed = await db.execute(sql`
    insert into job_runs (job, status, detail)
    select 'weekly_review', 'running', ${JSON.stringify({ week })}::jsonb
    where not exists (select 1 from job_runs where job = 'weekly_review' and detail->>'week' = ${week} and status in ('running','ok'))
      and (select count(*) from job_runs where job = 'weekly_review' and detail->>'week' = ${week} and status = 'error') < 3
    returning id`);
  const id = (claimed as unknown as { id: string }[])[0]?.id;
  if (!id) return;
  try {
    const text = await weeklyReviewAi();
    if (!text) throw new Error("IA no configurada");
    await sendHtml(chat, `<b>Revisión semanal</b>\n\n${truncate(text, MAX_TEXT - 40)}`);
    await db.update(jobRuns).set({ status: "ok", finishedAt: new Date() }).where(eq(jobRuns.id, id));
    log("revisión semanal enviada", week);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.update(jobRuns).set({ status: "error", finishedAt: new Date(), error: msg.slice(0, 500) }).where(eq(jobRuns.id, id));
    log("revisión semanal falló:", msg);
  }
}

async function dailyDigest() {
  const chat = allowedChat();
  if (!chat) return;
  const now = nowTz();
  const hhmm = format(now, "HH:mm");
  if (hhmm < "07:30" || hhmm > "20:00") return;
  const date = todayStr();
  // Reserva idempotente: solo inserta si no hay corrida running/ok hoy y hubo < 3 errores
  const claimed = await db.execute(sql`
    insert into job_runs (job, status, detail)
    select 'daily_digest', 'running', ${JSON.stringify({ date })}::jsonb
    where not exists (select 1 from job_runs where job = 'daily_digest' and detail->>'date' = ${date} and status in ('running','ok'))
      and (select count(*) from job_runs where job = 'daily_digest' and detail->>'date' = ${date} and status = 'error') < 3
    returning id`);
  const id = (claimed as unknown as { id: string }[])[0]?.id;
  if (!id) return;
  try {
    const base = await buildToday(true);
    let ai: string | null = null;
    let aiError: string | undefined;
    try { ai = await dailyDigestAi(); } catch (e) { aiError = e instanceof Error ? e.message : String(e); log("resumen con IA falló:", aiError); }
    if (ai) await sendHtml(chat, truncate(ai, MAX_TEXT), base.kb);
    else await bot.api.sendMessage(chat, base.text, { ...HTML, reply_markup: base.kb });
    await db.update(jobRuns).set({ status: "ok", finishedAt: new Date(), detail: { date, ai: Boolean(ai), aiError } }).where(eq(jobRuns.id, id));
    log("resumen diario enviado", date);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.update(jobRuns).set({ status: "error", finishedAt: new Date(), error: msg.slice(0, 500) }).where(eq(jobRuns.id, id));
    log("resumen diario falló:", msg);
  }
}

// Google Calendar: cada 5 min, o enseguida si recién se conectó. Aparte del tick para no demorar recordatorios.
let lastGcal = 0;
let gcalBusy = false;
let lastGcalLog = 0;
async function gcalTick() {
  if (gcalBusy) return;
  const sinceLast = Date.now() - lastGcal;
  if (sinceLast < 5 * 60_000 && !(await googleNeedsFirstSync()) && !(sinceLast >= 55_000 && (await googleHasUnsyncedTasks()))) return;
  gcalBusy = true;
  lastGcal = Date.now();
  try {
    const r = await runGoogleSync();
    if (r.skipped) return;
    // job_runs solo si hubo cambios, error, o como latido cada hora (evita 288 filas por día)
    if (r.changes || r.error || Date.now() - lastGcalLog >= 3600_000) {
      lastGcalLog = Date.now();
      await recordJob("gcal_sync", r.error ? "error" : "ok", { changes: r.changes }, r.error);
    }
    if (r.changes || r.error) log(`google calendar: ${r.changes} cambios${r.error ? `, error: ${r.error}` : ""}`);
  } catch (e) {
    log("google calendar falló:", e instanceof Error ? e.message : e);
  } finally {
    gcalBusy = false;
  }
}

let lastBeat = 0;
async function tick() {
  if (ticking) return;
  ticking = true;
  void gcalTick();
  try {
    await sendReminders();
    await dailyDigest();
    await weeklyReview();
    for (const [k, v] of pendingSteps) if (Date.now() - v.at > 3600_000) pendingSteps.delete(k);
    for (const [k, v] of pendingVisits) if (Date.now() - v.at > 600_000) pendingVisits.delete(k);
    if (Date.now() - lastBeat >= 3600_000) {
      lastBeat = Date.now();
      await recordJob("worker_heartbeat", "ok", { chatConfigured: Boolean(allowedChat()) });
      log("heartbeat");
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    log("tick falló:", msg);
    await recordJob("worker_tick", "error", {}, msg.slice(0, 500)).catch(() => {});
  } finally {
    ticking = false;
  }
}

// ---------- arranque ----------
const timer = setInterval(() => void tick(), 60_000);
const stop = async () => {
  clearInterval(timer);
  await bot.stop().catch(() => {});
  process.exit(0);
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);

bot.start({
  onStart: async (me) => {
    log(`bot @${me.username} escuchando (long polling); chat ${allowedChat() ? "configurado" : "SIN configurar"}`);
    await bot.api.setMyCommands([
      { command: "hoy", description: "Vencidas, tareas de hoy y prospectos con acción" },
      { command: "t", description: "Crear tarea: /t texto [hoy|mañana|dd/mm]" },
      { command: "p", description: "Prospectos con acción vencida u hoy" },
      { command: "v", description: "Registrar visita: /v empresa resumen" },
      { command: "siguiente", description: "La IA propone próximos pasos: /siguiente texto" },
      { command: "hecho", description: "Completar tareas abiertas" },
      { command: "kr", description: "Resultados clave (+1)" },
      { command: "ayuda", description: "Ayuda" },
    ]);
    void tick();
  },
}).catch((e) => { log("bot.start falló:", e instanceof Error ? e.message : e); process.exit(1); });
