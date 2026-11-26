import { createClient } from "@solana/kit";
import { solanaRpc } from "@solana/kit-plugin-rpc";
import { walletSigner } from "@solana/kit-plugin-wallet";

import { CHAIN, PUBLIC_RPC_URL } from "@/lib/solana/deployment";

/**
 * The single Solana client of the web app: Wallet Standard connection + RPC + transaction
 * planning and sending. The connected wallet is both fee payer and signer.
 *
 * In the browser, JSON-RPC goes through `/api/rpc` (the server adds the keyed endpoint).
 * Transactions are confirmed by polling that same route (`sendAndConfirm`), so no payment
 * depends on a WebSocket; the subscriptions endpoint is only configured for completeness.
 */
function rpcUrl(): string {
  if (typeof window === "undefined") return PUBLIC_RPC_URL;
  return `${window.location.origin}/api/rpc`;
}

export function createAppClient() {
  return createClient()
    .use(walletSigner({ chain: CHAIN }))
    .use(
      solanaRpc({
        rpcUrl: rpcUrl(),
        rpcSubscriptionsUrl: PUBLIC_RPC_URL.replace(/^http/, "ws"),
        // v0 messages: signed by every wallet today, and all of our transactions fit in them.
        transactionConfig: { version: 0 },
      }),
    );
}

export type AppClient = ReturnType<typeof createAppClient>;
