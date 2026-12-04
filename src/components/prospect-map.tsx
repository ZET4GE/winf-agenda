"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/fields";
import { buildRouteUrl, hasCoords, normCity, pickRouteStops, UNVISITED_STAGES } from "@/lib/route";
import { stageLabel } from "@/lib/labels";
import type { Prospect } from "./types";

// Colores apagados de ESTILO.md por prioridad: A ámbar, B iris, C gris tenue
const PRIO_COLOR = { A: "#f2a93b", B: "#6366f1", C: "#8a8f98" } as const;

function popupNode(p: Prospect): HTMLElement {
  // DOM con textContent (nunca innerHTML): los datos vienen de scraping/IA
  const root = document.createElement("div");
  root.className = "mapa-popup";
  const add = (tag: string, text: string, cls?: string) => {
    const el = document.createElement(tag);
    el.textContent = text;
    if (cls) el.className = cls;
    root.appendChild(el);
    return el;
  };
  add("strong", p.company);
  add("p", `${p.city ?? "Sin localidad"} · ${stageLabel(p.stage)}`, "mapa-popup-sub");
  if (p.need) add("p", p.need);
  if (p.nextAction) add("p", `Próximo paso: ${p.nextAction}`);
  const a = document.createElement("a");
  a.href = `/pipeline/${p.id}`;
  a.textContent = "Ver ficha";
  root.appendChild(a);
  return root;
}

export function ProspectMap({ prospects }: { prospects: Prospect[] }) {
  const el = useRef<HTMLDivElement>(null);
  const placed = useMemo(() => prospects.filter(hasCoords), [prospects]);
  const unplaced = prospects.length - placed.length;

  // Localidades con A/B sin visitar y con coordenadas
  const cities = useMemo(() => {
    const m = new Map<string, { name: string; n: number }>();
    for (const p of placed) {
      if (p.priority === "C" || !(UNVISITED_STAGES as readonly string[]).includes(p.stage) || !p.city) continue;
      const k = normCity(p.city);
      m.set(k, { name: p.city, n: (m.get(k)?.n ?? 0) + 1 });
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, v]) => ({ key: k, ...v }));
  }, [placed]);
  const [city, setCity] = useState("");
  const selected = city || cities[0]?.key || "";

  const stops = useMemo(() => (selected ? pickRouteStops(placed, selected) : []), [placed, selected]);
  const total = cities.find((c) => c.key === selected)?.n ?? 0;

  useEffect(() => {
    let map: import("leaflet").Map | null = null;
    let cancelled = false;
    void (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current) return;
      map = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([-30.7, -62.0], 9);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: "© OpenStreetMap",
        referrerPolicy: "origin", // la política de OSM pide Referer; la app manda no-referrer por defecto
      }).addTo(map);
      const pts: [number, number][] = [];
      for (const p of placed) {
        const c = PRIO_COLOR[p.priority];
        const icon = L.divIcon({
          className: "",
          html: `<span class="mapa-pin" style="background:${c}"></span>`,
          iconSize: [16, 16],
          iconAnchor: [8, 8],
          popupAnchor: [0, -10],
        });
        L.marker([p.lat!, p.lng!], { icon, title: `${p.company} (${p.priority})` }).bindPopup(popupNode(p)).addTo(map);
        pts.push([p.lat!, p.lng!]);
      }
      if (pts.length) map.fitBounds(pts, { padding: [32, 32], maxZoom: 13 });
    })();
    return () => { cancelled = true; map?.remove(); };
  }, [placed]);

  const route = () => {
    const url = buildRouteUrl(stops);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {cities.length > 0 ? (
          <>
            <Select aria-label="Localidad de la recorrida" value={selected} onChange={(e) => setCity(e.target.value)} className="w-auto min-w-44">
              {cities.map((c) => <option key={c.key} value={c.key}>{c.name} ({c.n})</option>)}
            </Select>
            <Button variant="secondary" onClick={route} disabled={!stops.length}>Armar recorrida</Button>
            <span className="text-[12px] text-tenue">
              A y B sin visitar: {stops.length}{total > stops.length ? ` de ${total} (máx. 9)` : ""}
            </span>
          </>
        ) : (
          <span className="text-[13px] text-tenue">No hay prospectos A o B sin visitar con ubicación.</span>
        )}
        <span className="ml-auto flex items-center gap-3 font-mono text-[11px] text-tenue">
          {(["A", "B", "C"] as const).map((k) => (
            <span key={k} className="flex items-center gap-1"><span className="size-2 rounded-full" style={{ background: PRIO_COLOR[k] }} />{k}</span>
          ))}
        </span>
      </div>
      {unplaced > 0 && <p className="text-[12px] text-tenue">{unplaced} sin ubicación (corré <span className="font-mono">npm run geocode</span> en el servidor).</p>}
      <div ref={el} role="region" aria-label="Mapa de prospectos" className="mapa h-[60vh] min-h-80 overflow-hidden rounded-xl border border-filete bg-carbono" />
    </div>
  );
}
