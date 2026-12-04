import { describe, expect, it } from "vitest";
import { buildRouteUrl, pickRouteStops, type RouteProspect } from "./route";

const mk = (i: number, over: Partial<RouteProspect> = {}): RouteProspect => ({
  id: String(i), company: `E${String(i).padStart(2, "0")}`, city: "Morteros", priority: "A", stage: "identified", lat: -30.7 + i * 0.001, lng: -62 + i * 0.001, ...over,
});

describe("pickRouteStops", () => {
  it("solo A/B sin visitar de la localidad, con coordenadas", () => {
    const list = [
      mk(1), mk(2, { priority: "B" }), mk(3, { priority: "C" }), mk(4, { stage: "visited" }),
      mk(5, { city: "Freyre" }), mk(6, { lat: null, lng: null }), mk(7, { city: " MORTEROS " }),
    ];
    expect(pickRouteStops(list, "morteros").map((p) => p.id).sort()).toEqual(["1", "2", "7"]);
  });
  it("máximo 9, priorizando A", () => {
    const list = [...Array.from({ length: 8 }, (_, i) => mk(i, { priority: "B" })), ...Array.from({ length: 5 }, (_, i) => mk(20 + i))];
    const s = pickRouteStops(list, "Morteros");
    expect(s).toHaveLength(9);
    expect(s.filter((p) => p.priority === "A")).toHaveLength(5);
  });
});

describe("buildRouteUrl", () => {
  it("sin paradas → null", () => expect(buildRouteUrl([])).toBeNull());
  it("una parada: solo destino", () => {
    const u = new URL(buildRouteUrl([{ lat: -30.7, lng: -62 }])!);
    expect(u.origin + u.pathname).toBe("https://www.google.com/maps/dir/");
    expect(u.searchParams.get("api")).toBe("1");
    expect(u.searchParams.get("destination")).toBe("-30.700000,-62.000000");
    expect(u.searchParams.has("waypoints")).toBe(false);
  });
  it("varias: la última es destino, el resto waypoints separados por |, máx. 9 puntos", () => {
    const pts = Array.from({ length: 12 }, (_, i) => ({ lat: -30 - i, lng: -60 - i }));
    const u = new URL(buildRouteUrl(pts)!);
    expect(u.searchParams.get("destination")).toBe("-38.000000,-68.000000");
    expect(u.searchParams.get("waypoints")!.split("|")).toHaveLength(8);
  });
});
