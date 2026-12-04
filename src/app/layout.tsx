import type { Metadata, Viewport } from "next";
import { Anton, Fraunces, IBM_Plex_Mono, Inter_Tight } from "next/font/google";
import "leaflet/dist/leaflet.css";
import "@tabler/icons-webfont/dist/tabler-icons.min.css";
import "../ui/styles.css";

const fraunces = Fraunces({ subsets: ["latin"], weight: ["600"], variable: "--font-fraunces", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-mono", display: "swap" });
const interTight = Inter_Tight({ subsets: ["latin"], variable: "--font-inter-tight", display: "swap" });
const anton = Anton({ subsets: ["latin"], weight: "400", variable: "--font-anton", display: "swap" });

export const metadata: Metadata = {
  title: "Wavecudo",
  description: "Early warning for dengue in Piura: where the water is, when the mosquitoes hatch and what to do. Alerta temprana de dengue en Piura.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f4efe3" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${fraunces.variable} ${plexMono.variable} ${interTight.variable} ${anton.variable}`}>
      <body>{children}</body>
    </html>
  );
}