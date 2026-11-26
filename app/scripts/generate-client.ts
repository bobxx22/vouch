/**
 * Generates the typed program client in `src/generated/vouch` from the Anchor IDL.
 *
 *   pnpm generate
 *
 * Reads the fresh IDL from `target/idl` when the program was just built (and refreshes the
 * committed copy in `idl/`), otherwise falls back to the committed copy.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { type AnchorIdl, rootNodeFromAnchor } from "@codama/nodes-from-anchor";
import { renderVisitor } from "@codama/renderers-js";
import { createFromRoot } from "codama";

const appDir = path.resolve(import.meta.dirname, "..");
const repoDir = path.resolve(appDir, "..");
const builtIdl = path.join(repoDir, "target", "idl", "vouch.json");
const committedIdl = path.join(repoDir, "idl", "vouch.json");

if (existsSync(builtIdl)) {
  mkdirSync(path.dirname(committedIdl), { recursive: true });
  copyFileSync(builtIdl, committedIdl);
}

const idl = JSON.parse(readFileSync(committedIdl, "utf8")) as AnchorIdl;
const codama = createFromRoot(rootNodeFromAnchor(idl));

await codama.accept(
  renderVisitor(appDir, {
    generatedFolder: "src/generated/vouch",
    syncPackageJson: false,
  }),
);

console.log(`Generated client for program ${(idl as { address?: string }).address}`);
