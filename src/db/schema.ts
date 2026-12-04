import {
  pgTable, uuid, text, timestamp, date, numeric, smallint, integer, bigint,
  jsonb, boolean, doublePrecision, uniqueIndex, index,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// Captura cruda: todo lo que entra por Telegram, audio o la web cae acá primero
export const inboxItems = pgTable("inbox_items", {
  id: id(),
  source: text("source", { enum: ["telegram", "voice", "web"] }).notNull().default("web"),
  rawText: text("raw_text"),
  audioPath: text("audio_path"),
  transcript: text("transcript"),
  status: text("status", { enum: ["new", "proposed", "done", "discarded"] }).notNull().default("new"),
  aiProposal: jsonb("ai_proposal"),
  telegramMessageId: bigint("telegram_message_id", { mode: "number" }),
  createdAt: createdAt(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
}, (t) => [index("inbox_status_idx").on(t.status, t.createdAt)]);

export const AREAS = ["comercial", "operaciones", "marca", "personal", "mejora"] as const;
export const HORIZONS = ["corto", "mediano", "largo"] as const;

export const goals = pgTable("goals", {
  id: id(),
  title: text("title").notNull(),
  why: text("why"),
  area: text("area", { enum: AREAS }).notNull().default("comercial"),
  horizon: text("horizon", { enum: HORIZONS }).notNull().default("corto"),
  periodStart: date("period_start").notNull(),
  periodEnd: date("period_end").notNull(),
  status: text("status", { enum: ["active", "done", "dropped"] }).notNull().default("active"),
  createdAt: createdAt(),
});

export const keyResults = pgTable("key_results", {
  id: id(),
  goalId: uuid("goal_id").notNull().references(() => goals.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  unit: text("unit").notNull().default(""),
  kind: text("kind", { enum: ["actividad", "resultado"] }).notNull().default("resultado"),
  startValue: numeric("start_value", { mode: "number" }).notNull().default(0),
  targetValue: numeric("target_value", { mode: "number" }).notNull(),
  currentValue: numeric("current_value", { mode: "number" }).notNull().default(0),
  dueDate: date("due_date"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("key_results_goal_idx").on(t.goalId)]);

export const krCheckins = pgTable("kr_checkins", {
  id: id(),
  keyResultId: uuid("key_result_id").notNull().references(() => keyResults.id, { onDelete: "cascade" }),
  value: numeric("value", { mode: "number" }).notNull(),
  note: text("note"),
  createdAt: createdAt(),
});

export const PROSPECT_STAGES = [
  "identified", "contacted", "visit_scheduled", "visited", "quote_sent", "negotiation", "won", "lost",
] as const;

export const prospects = pgTable("prospects", {
  id: id(),
  company: text("company").notNull(),
  industry: text("industry"),
  contactName: text("contact_name"),
  phone: text("phone"),
  email: text("email"),
  website: text("website"),
  social: text("social"),
  address: text("address"),
  city: text("city"),
  distanceKm: numeric("distance_km", { mode: "number" }),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  priority: text("priority", { enum: ["A", "B", "C"] }).notNull().default("B"),
  source: text("source"),
  need: text("need"),
  evidence: text("evidence"),
  offer: text("offer"),
  sourceUrl: text("source_url"),
  stage: text("stage", { enum: PROSPECT_STAGES }).notNull().default("identified"),
  estValue: numeric("est_value", { mode: "number" }),
  currency: text("currency").notNull().default("ARS"),
  nextAction: text("next_action"),
  nextActionAt: timestamp("next_action_at", { withTimezone: true }),
  lastContactAt: timestamp("last_contact_at", { withTimezone: true }),
  lostReason: text("lost_reason"),
  erpClientId: uuid("erp_client_id"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("prospects_stage_idx").on(t.stage), uniqueIndex("prospects_company_city_uq").on(t.company, t.city)]);

export const TASK_STATUSES = ["todo", "doing", "waiting", "done", "cancelled"] as const;

export const tasks = pgTable("tasks", {
  id: id(),
  title: text("title").notNull(),
  notes: text("notes"),
  status: text("status", { enum: TASK_STATUSES }).notNull().default("todo"),
  priority: smallint("priority").notNull().default(2), // 1 alta · 2 media · 3 baja
  area: text("area", { enum: AREAS }).notNull().default("comercial"),
  dueDate: date("due_date"),
  scheduledStart: timestamp("scheduled_start", { withTimezone: true }),
  scheduledEnd: timestamp("scheduled_end", { withTimezone: true }),
  estimateMin: integer("estimate_min"),
  goalId: uuid("goal_id").references(() => goals.id, { onDelete: "set null" }),
  keyResultId: uuid("key_result_id").references(() => keyResults.id, { onDelete: "set null" }),
  prospectId: uuid("prospect_id").references(() => prospects.id, { onDelete: "set null" }),
  parentTaskId: uuid("parent_task_id"),
  recurrence: text("recurrence"),
  gcalEventId: text("gcal_event_id"),
  gcalEtag: text("gcal_etag"),
  lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
  snoozedUntil: timestamp("snoozed_until", { withTimezone: true }),
  createdAt: createdAt(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, (t) => [index("tasks_status_idx").on(t.status), index("tasks_due_idx").on(t.dueDate), index("tasks_prospect_idx").on(t.prospectId)]);

export const interactions = pgTable("interactions", {
  id: id(),
  prospectId: uuid("prospect_id").notNull().references(() => prospects.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["call", "whatsapp", "visit", "email", "note"] }).notNull(),
  summary: text("summary").notNull(),
  outcome: text("outcome"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("interactions_prospect_idx").on(t.prospectId, t.occurredAt)]);

export const reminders = pgTable("reminders", {
  id: id(),
  taskId: uuid("task_id").references(() => tasks.id, { onDelete: "cascade" }),
  prospectId: uuid("prospect_id").references(() => prospects.id, { onDelete: "cascade" }),
  remindAt: timestamp("remind_at", { withTimezone: true }).notNull(),
  message: text("message").notNull(),
  channel: text("channel", { enum: ["telegram", "whatsapp"] }).notNull().default("telegram"),
  status: text("status", { enum: ["pending", "sending", "sent", "error"] }).notNull().default("pending"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  error: text("error"),
}, (t) => [index("reminders_due_idx").on(t.status, t.remindAt)]);

export const calendarEvents = pgTable("calendar_events", {
  id: id(),
  gcalCalendarId: text("gcal_calendar_id").notNull(),
  gcalEventId: text("gcal_event_id").notNull(),
  etag: text("etag"),
  title: text("title"),
  startAt: timestamp("start_at", { withTimezone: true }),
  endAt: timestamp("end_at", { withTimezone: true }),
  allDay: boolean("all_day").notNull().default(false),
  status: text("status"),
  taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("calendar_events_uq").on(t.gcalCalendarId, t.gcalEventId)]);

export const gcalSyncState = pgTable("gcal_sync_state", {
  gcalCalendarId: text("gcal_calendar_id").primaryKey(),
  syncToken: text("sync_token"),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  lastError: text("last_error"),
});

export const oauthTokens = pgTable("oauth_tokens", {
  provider: text("provider").primaryKey(),
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  scope: text("scope"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiRuns = pgTable("ai_runs", {
  id: id(),
  kind: text("kind", { enum: ["triage", "daily", "weekly", "next_steps"] }).notNull(),
  model: text("model").notNull(),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  costUsd: numeric("cost_usd", { mode: "number" }),
  outputMd: text("output_md"),
  createdAt: createdAt(),
});

export const jobRuns = pgTable("job_runs", {
  id: id(),
  job: text("job").notNull(),
  status: text("status", { enum: ["running", "ok", "error"] }).notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  detail: jsonb("detail"),
  error: text("error"),
});

export type Task = typeof tasks.$inferSelect;
export type Goal = typeof goals.$inferSelect;
export type KeyResult = typeof keyResults.$inferSelect;
export type Prospect = typeof prospects.$inferSelect;
export type InboxItem = typeof inboxItems.$inferSelect;
