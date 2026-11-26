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

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  agentRules: false,
  // The embedded development database ships a WASM build of Postgres; keep it out of the bundle.
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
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
