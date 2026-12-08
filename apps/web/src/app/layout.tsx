import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Shippori_Mincho_B1 } from "next/font/google";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import "./globals.css";

const mincho = Shippori_Mincho_B1({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-mincho" });
const plex = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono" });

export const metadata: Metadata = {
  title: { default: "KageWatch: distributed uptime monitoring", template: "%s | KageWatch" },
  description:
    "Watch from every horizon. Verify every signal. Let no failure go unnoticed. KageWatch checks your sites and APIs from several regions and alerts you only when they agree.",
};

export const viewport: Viewport = { themeColor: "#090e17" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${mincho.variable} ${plex.variable} ${plexMono.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
