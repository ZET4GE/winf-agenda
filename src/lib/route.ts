// Armado de recorridas (puro, sin DB ni red): selección de paradas y URL de Google Maps.
export type RouteProspect = {
  id: string;
  company: string;
  city: string | null;
  priority: "A" | "B" | "C";
  stage: string;
  lat: number | null;
  lng: number | null;
};

export const MAX_ROUTE_STOPS = 9;
/** Etapas "sin visitar": todavía no se fue al lugar. */
export const UNVISITED_STAGES = ["identified", "contacted", "visit_scheduled"] as const;

export const normCity = (c: string | null | undefined) => (c ?? "").trim().toLocaleLowerCase("es");

export const hasCoords = <T extends RouteProspect>(p: T): p is T & { lat: number; lng: number } =>
  typeof p.lat === "number" && typeof p.lng === "number" && Number.isFinite(p.lat) && Number.isFinite(p.lng);

const dist2 = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => (a.lat - b.lat) ** 2 + (a.lng - b.lng) ** 2;

/** A y B sin visitar, de esa localidad, con coordenadas. Orden: prioridad, luego vecino más cercano. Máx. 9. */
export function pickRouteStops<T extends RouteProspect>(list: T[], city: string, max = MAX_ROUTE_STOPS): (T & { lat: number; lng: number })[] {
  const c = normCity(city);
  const pool = list.filter((p) => normCity(p.city) === c && p.priority !== "C" && (UNVISITED_STAGES as readonly string[]).includes(p.stage) && hasCoords(p)) as (T & { lat: number; lng: number })[];
  // Si hay más de `max`, quedan primero las A (y por nombre, para ser estable)
  const ranked = [...pool].sort((a, b) => a.priority.localeCompare(b.priority) || a.company.localeCompare(b.company, "es")).slice(0, max);
  if (ranked.length <= 2) return ranked;
  const out = [ranked.shift()!];
  while (ranked.length) {
    const last = out[out.length - 1];
    let bi = 0;
    for (let i = 1; i < ranked.length; i++) if (dist2(last, ranked[i]) < dist2(last, ranked[bi])) bi = i;
    out.push(ranked.splice(bi, 1)[0]);
  }
  return out;
}

const pt = (p: { lat: number; lng: number }) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;

/**
 * URL de direcciones de Google Maps. Sin origen (usa la ubicación actual), la última parada es el destino
 * y las anteriores son waypoints. Máx. 9 puntos en total (límite de la URL de Maps: 9 waypoints).
 */
export function buildRouteUrl(stops: { lat: number; lng: number }[], max = MAX_ROUTE_STOPS): string | null {
  const s = stops.slice(0, max);
  if (!s.length) return null;
  const q = new URLSearchParams({ api: "1", travelmode: "driving", destination: pt(s[s.length - 1]) });
  if (s.length > 1) q.set("waypoints", s.slice(0, -1).map(pt).join("|"));
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}
