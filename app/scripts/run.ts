/**
 * Tiny launcher so every script shares one command: `pnpm script <name> [args]`.
 */
export {};

const [scriptName, ...rest] = process.argv.slice(2);
if (!scriptName) {
  console.error("Usage: pnpm script <name> [args]");
  process.exit(1);
}
process.argv = [process.argv[0]!, process.argv[1]!, ...rest];
await import(`./${scriptName}.ts`);
