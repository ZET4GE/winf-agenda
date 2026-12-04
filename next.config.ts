import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// CSP sin nonce: Next 15 (App Router) inyecta scripts inline para hidratar (RSC payload,
// bootstrap), y un nonce obliga a renderizado dinámico en todas las páginas vía middleware.
// Para una app privada de un solo usuario, detrás de Cloudflare Access, se acepta
// 'unsafe-inline' en script-src y style-src (Tailwind/Next emiten estilos inline).
// El resto es estricto: sin orígenes externos, sin frames, sin object, sin base-uri ajena.
// 'unsafe-eval' solo en desarrollo (React Refresh / HMR).
// Única excepción: img-src admite https://tile.openstreetmap.org (tiles del mapa de prospectos).
// Si en fase 4 se agrega algún origen externo (p. ej. fuentes), sumarlo acá explícitamente.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: http://localhost:*" : ""}`,
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" }, // redundante con frame-ancestors, para navegadores viejos
  { key: "Referrer-Policy", value: "no-referrer" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  // HSTS: Cloudflare termina TLS; el navegador solo lo respeta sobre HTTPS.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: {
    serverActions: {
      // Origin permitido para Server Actions (protección CSRF de Next: compara Origin con Host).
      allowedOrigins: ["agenda.winf.com.ar"],
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Nada de páginas autenticadas en cachés intermedias
      {
        source: "/((?!_next/static|_next/image|favicon.ico).*)",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
};

export default nextConfig;
