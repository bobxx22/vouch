import "./globals.css";

import type { Metadata, Viewport } from "next";
import { Archivo, IBM_Plex_Mono, Roboto_Flex } from "next/font/google";
import type { CSSProperties } from "react";

import { AppShell } from "@/components/shell/app-shell";
import { prefsBootScript } from "@/lib/shared/prefs";

import { Providers } from "./providers";

// One family for all Latin text: its width axis gives wide, heavy display type and numerals
// without bringing in a second typeface for them.
const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  display: "swap",
});

/**
 * The font loader pairs every family with a stand-in (Arial resized to the family's metrics)
 * that claims every character. For Archivo that stand-in would also catch Cyrillic, before
 * the Cyrillic family further down the list gets a chance. So only Archivo's own name goes
 * into `--font-archivo`; `globals.css` adds a stand-in of its own that is limited to Latin.
 */
const archivoFamily = archivo.style.fontFamily.split(",")[0]!.trim();

// Archivo has no Cyrillic. This family stands behind it for those letters only: it has the
// same two axes (weight and width), so the wide, heavy display style carries over to Russian
// text instead of dropping to a system font. Not preloaded: a browser fetches it when a page
// actually shows Cyrillic.
const cyrillic = Roboto_Flex({
  subsets: ["cyrillic"],
  axes: ["wdth"],
  variable: "--font-cyrillic",
  display: "swap",
  preload: false,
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
    // The script below adds attributes to <html> before React starts, which is the one
    // difference from the server markup that hydration is told to accept.
    <html
      lang="en"
      className={`${cyrillic.variable} ${plexMono.variable} antialiased`}
      style={{ "--font-archivo": archivoFamily } as CSSProperties}
      suppressHydrationWarning
    >
      <head>
        {/* Applies the saved layout and language before the first paint; see `prefsBootScript`. */}
        <script dangerouslySetInnerHTML={{ __html: prefsBootScript() }} />
      </head>
      <body>
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
