// Seed idempotente: prospectos desde scripts/prospectos.csv + objetivos y tareas iniciales.
// Uso: npm run db:seed
import { readFileSync } from "node:fs";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../src/db";
import { goals, keyResults, prospects, tasks } from "../src/db/schema";

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); if (row.some((x) => x !== "")) rows.push(row); }
  return rows;
}

const nz = (s: string | undefined) => {
  const v = (s ?? "").trim();
  return v === "" || /^no (encontrad|verificad)/i.test(v) ? null : v;
};
const cleanPhone = (s: string | undefined) => nz((s ?? "").replace(/^['’`]+/, ""));
const parseDateTime = (s: string) => {
  const v = s.trim();
  if (!v) return null;
  const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const iso = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : v;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T09:00:00-03:00` : iso);
  return Number.isNaN(d.getTime()) ? null : d;
};
const STAGE_BY_ESTADO: Record<string, (typeof prospects.$inferInsert)["stage"]> = {
  "por visitar": "identified", identificado: "identified", contactado: "contacted", "visita agendada": "visit_scheduled",
  visitado: "visited", "presupuesto enviado": "quote_sent", "negociación": "negotiation", ganado: "won", perdido: "lost",
};

async function seedProspects() {
  const rows = parseCsv(readFileSync(path.join(__dirname, "prospectos.csv"), "utf8").replace(/^﻿/, ""));
  const header = rows[0];
  const col = (name: string) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`Falta la columna "${name}" en el CSV`);
    return i;
  };
  const C = Object.fromEntries(
    ["Prioridad", "Empresa", "Localidad", "Km aprox", "Rubro", "Necesidad detectada", "Servicio a ofrecer", "Estado",
      "Próxima acción", "Fecha próx. acción", "Teléfono", "Web", "Redes", "Evidencia", "Fuente (Google)"].map((n) => [n, col(n)]),
  );
  let n = 0;
  for (const r of rows.slice(1)) {
    const g = (k: string) => r[C[k]];
    const company = g("Empresa").trim();
    if (!company) continue;
    const km = parseFloat(g("Km aprox").replace(",", "."));
    const prio = g("Prioridad").trim().toUpperCase();
    const descriptive = {
      industry: nz(g("Rubro")),
      phone: cleanPhone(g("Teléfono")),
      website: nz(g("Web")),
      social: nz(g("Redes")),
      distanceKm: Number.isFinite(km) ? km : null,
      need: nz(g("Necesidad detectada")),
      offer: nz(g("Servicio a ofrecer")),
      evidence: nz(g("Evidencia")),
      sourceUrl: nz(g("Fuente (Google)")),
      source: "Google",
    };
    await db
      .insert(prospects)
      .values({
        company,
        city: g("Localidad").trim() || null,
        priority: (["A", "B", "C"].includes(prio) ? prio : "B") as "A" | "B" | "C",
        stage: STAGE_BY_ESTADO[g("Estado").trim().toLowerCase()] ?? "identified",
        nextAction: nz(g("Próxima acción")),
        nextActionAt: parseDateTime(g("Fecha próx. acción")),
        ...descriptive,
      })
      // En re-ejecuciones solo se refrescan datos descriptivos: etapa, prioridad y próxima acción se respetan.
      .onConflictDoUpdate({ target: [prospects.company, prospects.city], set: { ...descriptive, updatedAt: new Date() } });
    n++;
  }
  return n;
}

type KrSeed = { title: string; unit: string; kind: "actividad" | "resultado"; target: number };
async function ensureGoal(
  g: { title: string; area: "comercial" | "mejora" | "marca"; horizon: "corto" | "mediano"; start: string; end: string },
  krs: KrSeed[],
) {
  let [goal] = await db.select().from(goals).where(eq(goals.title, g.title));
  if (!goal) {
    [goal] = await db.insert(goals).values({ title: g.title, area: g.area, horizon: g.horizon, periodStart: g.start, periodEnd: g.end }).returning();
  }
  for (const k of krs) {
    const [exists] = await db.select({ id: keyResults.id }).from(keyResults).where(and(eq(keyResults.goalId, goal.id), eq(keyResults.title, k.title)));
    if (!exists) {
      await db.insert(keyResults).values({
        goalId: goal.id, title: k.title, unit: k.unit, kind: k.kind, startValue: 0, targetValue: k.target, currentValue: 0, dueDate: g.end,
      });
    }
  }
  return goal.id;
}

async function ensureTask(t: Partial<typeof tasks.$inferInsert> & { title: string }) {
  const [exists] = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.title, t.title));
  if (!exists) await db.insert(tasks).values(t);
}

async function main() {
  const nProspects = await seedProspects();

  const gClientes = await ensureGoal(
    { title: "Conseguir 6 clientes nuevos fuera de Starlink", area: "comercial", horizon: "corto", start: "2026-12-07", end: "2027-03-07" },
    [
      { title: "Visitas presenciales", unit: "visitas", kind: "actividad", target: 100 },
      { title: "Presupuestos enviados", unit: "presupuestos", kind: "actividad", target: 36 },
      { title: "Clientes nuevos", unit: "clientes", kind: "resultado", target: 6 },
      { title: "Clientes con abono mensual", unit: "clientes", kind: "resultado", target: 3 },
    ],
  );
  await ensureGoal(
    { title: "Herramienta WINF Agenda en uso", area: "mejora", horizon: "corto", start: "2026-12-07", end: "2026-12-31" },
    [{ title: "MVP en uso", unit: "MVP", kind: "resultado", target: 1 }],
  );
  await ensureGoal(
    { title: "Casos de éxito publicados en @winf_tec", area: "marca", horizon: "mediano", start: "2026-12-07", end: "2027-03-07" },
    [{ title: "Casos de éxito publicados", unit: "casos", kind: "resultado", target: 4 }],
  );

  const [krVisitas] = await db.select({ id: keyResults.id }).from(keyResults).where(and(eq(keyResults.goalId, gClientes), eq(keyResults.title, "Visitas presenciales")));
  const [krPres] = await db.select({ id: keyResults.id }).from(keyResults).where(and(eq(keyResults.goalId, gClientes), eq(keyResults.title, "Presupuestos enviados")));

  await ensureTask({ title: "Mandar WhatsApp de reactivación al almacén (opción 1 local)", priority: 1, area: "comercial", dueDate: "2026-12-07", goalId: gClientes });
  await ensureTask({ title: "Armar presupuesto tipo Wi-Fi para comercios (Básico/Pro)", priority: 2, area: "comercial", goalId: gClientes, keyResultId: krPres?.id });
  await ensureTask({ title: "Armar presupuesto tipo Perfil de Google", priority: 2, area: "comercial", goalId: gClientes, keyResultId: krPres?.id });
  await ensureTask({ title: "Imprimir cartel de muestra con QR", priority: 2, area: "comercial", goalId: gClientes });
  await ensureTask({ title: "Visitar los 10 prospectos A de Morteros", priority: 1, area: "comercial", dueDate: "2026-12-11", goalId: gClientes, keyResultId: krVisitas?.id });
  await ensureTask({ title: "Pedir tabla de honorarios a administracion@cpcipc.org.ar", priority: 2, area: "operaciones" });

  const count = async (t: string) => (await db.execute(sql.raw(`select count(*)::int as n from ${t}`)))[0].n;
  console.log({
    csv_rows: nProspects, prospects: await count("prospects"), goals: await count("goals"),
    key_results: await count("key_results"), tasks: await count("tasks"),
  });
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
