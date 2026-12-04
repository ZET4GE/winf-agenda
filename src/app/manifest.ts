import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "WINF Agenda",
    short_name: "Agenda",
    description: "Agenda, tareas, objetivos y pipeline comercial de WINF.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#08090A",
    theme_color: "#08090A",
    lang: "es-AR",
    icons: [
      { src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png", purpose: "any" },
    ],
  };
}
