import type { MetadataRoute } from "next";

/** Web app manifest: lets the app be installed on a phone and run full-screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Vouch",
    short_name: "Vouch",
    description:
      "Asks, bonded promises, wheel auctions and supporter-only stories. Escrowed and verifiable on Solana.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#040407",
    theme_color: "#040407",
    categories: ["social", "finance"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Create a post", url: "/create" },
      { name: "Get test USDC", url: "/faucet" },
    ],
  };
}
