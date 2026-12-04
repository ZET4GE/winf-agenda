import { describe, expect, it, vi } from "vitest";
import { createGeocoder, jitter, USER_AGENT } from "./geocode";

const hit = (lat: string, lon: string) => ({ ok: true, status: 200, json: async () => [{ lat, lon }] });
const empty = { ok: true, status: 200, json: async () => [] };

describe("geocoder", () => {
  it("cachea por localidad (también mayúsculas/espacios) y manda User-Agent", async () => {
    const fetch = vi.fn().mockResolvedValue(hit("-30.71", "-61.99"));
    const g = createGeocoder({ fetch, sleep: async () => {} });
    const a = await g.geocodeCity("Morteros");
    const b = await g.geocodeCity(" morteros ");
    expect(a).toEqual({ lat: -30.71, lng: -61.99 });
    expect(b).toEqual(a);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toContain("Morteros%2C+C%C3%B3rdoba%2C+Argentina");
    expect(init.headers["User-Agent"]).toBe(USER_AGENT);
  });
  it("si Córdoba no da resultado prueba Santa Fe y cachea el fallo", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(empty).mockResolvedValueOnce(hit("-31.2", "-61.5")).mockResolvedValue(empty);
    const g = createGeocoder({ fetch, sleep: async () => {} });
    expect(await g.geocodeCity("Sunchales")).toEqual({ lat: -31.2, lng: -61.5 });
    expect(fetch.mock.calls[1][0]).toContain("Santa+Fe");
    expect(await g.geocodeCity("Nadalandia")).toBeNull();
    const n = fetch.mock.calls.length;
    expect(await g.geocodeCity("Nadalandia")).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(n);
  });
  it("espera ≥1 s entre consultas reales", async () => {
    let t = 1000;
    const sleep = vi.fn(async (ms: number) => { t += ms; });
    const g = createGeocoder({ fetch: vi.fn().mockResolvedValue(hit("-30", "-60")), sleep, now: () => t });
    await g.geocodeCity("A");
    await g.geocodeCity("B");
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep.mock.calls[0][0]).toBeGreaterThanOrEqual(1000);
  });
  it("error HTTP corta", async () => {
    const g = createGeocoder({ fetch: vi.fn().mockResolvedValue({ ok: false, status: 429, json: async () => ({}) }), sleep: async () => {} });
    await expect(g.geocodeCity("X")).rejects.toThrow("429");
  });
});

describe("jitter", () => {
  it("es determinístico, chico y distinto por id", () => {
    const base = { lat: -30.7, lng: -62 };
    const a = jitter(base, "id-1");
    expect(jitter(base, "id-1")).toEqual(a);
    expect(jitter(base, "id-2")).not.toEqual(a);
    expect(Math.abs(a.lat - base.lat)).toBeLessThan(0.005);
    expect(Math.abs(a.lng - base.lng)).toBeLessThan(0.006);
  });
});
