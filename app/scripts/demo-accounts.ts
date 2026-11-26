/**
 * Prints the addresses of the demo wallet's accounts for the local development seed.
 *
 *   pnpm script demo-accounts
 */
import { demoSigners } from "./lib";

const signers = await demoSigners();
if (signers.length === 0) {
  console.log("NEXT_PUBLIC_DEMO_WALLET_SEED is not set: the demo wallet uses random accounts per browser.");
} else {
  signers.forEach((signer, index) => console.log(`Demo ${index + 1}: ${signer.address}`));
}
