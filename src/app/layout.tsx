import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "WINF Agenda", template: "%s · WINF Agenda" },
  description: "Agenda, tareas, objetivos y pipeline comercial de WINF.",
  applicationName: "WINF Agenda",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "WINF Agenda", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#08090a",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" className="dark">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
