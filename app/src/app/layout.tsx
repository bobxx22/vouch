import "./globals.css";

import type { Metadata, Viewport } from "next";
import { Archivo, IBM_Plex_Mono } from "next/font/google";

import { AppShell } from "@/components/shell/app-shell";

import { Providers } from "./providers";

// One family for everything: its width axis gives wide, heavy display type and numerals
// without bringing in a second typeface.
const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});

// Monospace is functional here: addresses, signatures and hashes.
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
  display: "swap",
});

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    default: "Vouch: support people, not promises",
    template: "%s · Vouch",
  },
  description:
    "Asks, bonded promises, wheel auctions and supporter-only stories on Solana. Every dollar sits in escrow, every promise and every spin can be verified on-chain.",
  applicationName: "Vouch",
  manifest: "/manifest.webmanifest",
  openGraph: {
    title: "Vouch: support people, not promises",
    description:
      "Asks, bonded promises, wheel auctions and supporter-only stories. Escrowed and verifiable on Solana.",
    type: "website",
  },
  appleWebApp: { capable: true, title: "Vouch", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#040407",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${archivo.variable} ${plexMono.variable} antialiased`}>
      <body>
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
