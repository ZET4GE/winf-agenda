import { sql } from "drizzle-orm";
import { db } from "@/db";

export const dynamic = "force-dynamic";

// Para Zabbix: 200 si la base responde. Sin datos sensibles.
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true, db: "ok", time: new Date().toISOString() });
  } catch {
    return Response.json({ ok: false, db: "error" }, { status: 503 });
  }
}
