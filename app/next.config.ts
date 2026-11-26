import { existsSync } from "node:fs";
import path from "node:path";

import type { NextConfig } from "next";

// Local development keeps a single `.env.local` at the repository root (shared with the
// program scripts). Variables that are already set win, so on Vercel the project settings
// stay in charge and this is a no-op.
const rootEnv = path.resolve(process.cwd(), "..", ".env.local");
if (existsSync(rootEnv)) {
  process.loadEnvFile(rootEnv);
}

// Sent with every response. The app is never meant to be framed (a click inside a frame
// could otherwise be turned into a signed transaction), plugins and <base> tricks are off,
// and browsers must not guess content types.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  agentRules: false,
  // The embedded development database ships a WASM build of Postgres; keep it out of the bundle.
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
