import "./globals.css";

import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { AppShell } from "@/components/shell/app-shell";
import { prefsBootScript } from "@/lib/shared/prefs";

import { Providers } from "./providers";

/*
 * One family for everything: a plain Swiss grotesque with Latin and Cyrillic in the same
 * design, so English and Russian are set in the same typeface. Only the Latin file is
 * preloaded; the stylesheet still lists the Cyrillic one, and a browser fetches it when a
 * page actually shows those letters.
 */
const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
});

// The mono companion: labels (uppercase, tracked out), addresses, signatures and hashes.
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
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
  themeColor: "#000000",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script below adds attributes to <html> before React starts, which is the one
    // difference from the server markup that hydration is told to accept.
    <html
      lang="en"
      className={`${geist.variable} ${geistMono.variable} antialiased`}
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
