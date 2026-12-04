import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "WINF Agenda",
    short_name: "Agenda",
    description: "Agenda, tareas, objetivos y pipeline comercial de WINF.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#10181c",
    theme_color: "#10181c",
    lang: "es-AR",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
