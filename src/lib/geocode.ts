// Geocodificación por localidad con Nominatim (puro: fetch y sleep se inyectan, así se testea sin red).
export const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
export const USER_AGENT = "WINF-Agenda/1.0 (contacto@winf.com.ar)";
export const PROVINCES = ["Córdoba", "Santa Fe"] as const;
const MIN_GAP_MS = 1100; // política de Nominatim: máx. 1 req/s

export type LatLng = { lat: number; lng: number };
type FetchLike = (url: string, init: { headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export function createGeocoder(opts: { fetch?: FetchLike; sleep?: (ms: number) => Promise<void>; now?: () => number } = {}) {
  const doFetch: FetchLike = opts.fetch ?? ((u, i) => fetch(u, i));
  const sleep = opts.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;
  const cache = new Map<string, LatLng | null>();
  let lastReq = 0;
  let requests = 0;

  async function query(q: string): Promise<LatLng | null> {
    const wait = lastReq + MIN_GAP_MS - now();
    if (lastReq && wait > 0) await sleep(wait);
    lastReq = now();
    requests++;
    const url = `${NOMINATIM_URL}?${new URLSearchParams({ q, format: "jsonv2", limit: "1", countrycodes: "ar" })}`;
    const res = await doFetch(url, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "es" } });
    if (!res.ok) throw new Error(`Nominatim respondió ${res.status}`);
    const data = await res.json();
    const first = Array.isArray(data) ? (data[0] as { lat?: string; lon?: string } | undefined) : undefined;
    const lat = Number(first?.lat), lng = Number(first?.lon);
    return first && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }

  return {
    /** Una consulta por localidad (se cachea también el "no encontrado"): Córdoba primero, después Santa Fe. */
    async geocodeCity(city: string): Promise<LatLng | null> {
      const key = city.trim().toLocaleLowerCase("es");
      if (!key) return null;
      if (cache.has(key)) return cache.get(key) ?? null;
      let found: LatLng | null = null;
      for (const prov of PROVINCES) {
        found = await query(`${city.trim()}, ${prov}, Argentina`);
        if (found) break;
      }
      cache.set(key, found);
      return found;
    },
    get requests() { return requests; },
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Desplazamiento determinístico (por id) de ~50–400 m para que los de una misma localidad no se superpongan. */
export function jitter(base: LatLng, seed: string): LatLng {
  const h = hash(seed);
  const angle = ((h & 0xffff) / 0xffff) * 2 * Math.PI;
  const radius = 0.0005 + (((h >>> 16) & 0xffff) / 0xffff) * 0.0035; // grados
  return { lat: base.lat + Math.sin(angle) * radius, lng: base.lng + (Math.cos(angle) * radius) / Math.cos((base.lat * Math.PI) / 180) };
}
