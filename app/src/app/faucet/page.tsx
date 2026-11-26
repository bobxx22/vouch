import type { Metadata } from "next";

import { FaucetPanel } from "@/components/faucet/faucet-panel";

export const metadata: Metadata = {
  title: "Faucet",
  description: "Free test USDC and devnet SOL to try Vouch.",
};

export default function FaucetPage() {
  return <FaucetPanel />;
}
