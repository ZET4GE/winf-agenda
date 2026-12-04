// Geocodifica prospectos sin lat/lng por localidad (Nominatim, 1 req/s, cache por localidad).
// Se puede repetir: solo toca los que no tienen coordenadas. Uso: npm run geocode
import { eq, isNull, isNotNull, and } from "drizzle-orm";
import { db } from "@/db";
import { prospects } from "@/db/schema";
import { createGeocoder, jitter } from "@/lib/geocode";

async function main() {
  const pending = await db.select({ id: prospects.id, company: prospects.company, city: prospects.city })
    .from(prospects).where(and(isNull(prospects.lat), isNotNull(prospects.city)));
  console.log(`[geocode] ${pending.length} prospecto(s) sin coordenadas`);
  const geo = createGeocoder();
  let ok = 0, miss = 0;
  for (const p of pending) {
    const base = await geo.geocodeCity(p.city!);
    if (!base) { miss++; console.log(`[geocode] sin resultado: ${p.city} (${p.company})`); continue; }
    const pos = jitter(base, p.id);
    await db.update(prospects).set({ lat: pos.lat, lng: pos.lng }).where(eq(prospects.id, p.id));
    ok++;
  }
  console.log(`[geocode] listo: ${ok} ubicados, ${miss} sin resultado, ${geo.requests} consulta(s) a Nominatim`);
  process.exit(0);
}
main().catch((e) => { console.error("[geocode] falló:", e instanceof Error ? e.message : e); process.exit(1); });
