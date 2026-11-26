import type {
  Base64EncodedWireTransaction,
  GetBlockHeightApi,
  GetSignatureStatusesApi,
  Instruction,
  Rpc,
  SendTransactionApi,
  Signature,
} from "@solana/kit";

/**
 * Sends a transaction and waits for it by asking the RPC for its status over plain HTTP.
 *
 * The usual way to wait is a WebSocket subscription. That adds a second endpoint that has to
 * stay healthy for every payment, and when a provider throttles or drops the socket the wait
 * never ends. Polling needs nothing but the RPC that accepted the transaction, works the same
 * in a serverless function, a script and the browser, and always finishes: with a confirmation,
 * with the program's error, or when the blockhash expires.
 */

type SignedPlan = {
  context: {
    /** Missing only when the fee payer has not signed, which never happens with our signers. */
    signature?: Signature;
    transactionBase64: Base64EncodedWireTransaction;
    transaction: { lifetimeConstraint: object };
  };
};

/** The part of a Kit plugin client this helper needs (`solanaRpc` provides all of it). */
export type SendingClient = {
  rpc: Rpc<SendTransactionApi & GetSignatureStatusesApi & GetBlockHeightApi>;
  /** Plans the transaction, estimates its compute budget by simulation and signs it. */
  signTransaction: (instructions: Instruction[]) => Promise<SignedPlan>;
};

export type SendResult = { context: { signature: Signature } };

const POLL_MS = 600;
const RESEND_EVERY = 4;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class TransactionFailedError extends Error {
  constructor(
    readonly signature: Signature,
    readonly reason: unknown,
  ) {
    super(`Transaction ${signature} failed: ${JSON.stringify(reason, (_, value: unknown) => (typeof value === "bigint" ? value.toString() : value))}`);
    this.name = "TransactionFailedError";
  }
}

export class TransactionExpiredError extends Error {
  constructor(readonly signature: Signature) {
    super(`Transaction ${signature} was not confirmed before its blockhash expired. It was not executed; try again.`);
    this.name = "TransactionExpiredError";
  }
}

export async function sendAndConfirm(
  client: SendingClient,
  instructions: Instruction[],
): Promise<SendResult> {
  // A failing instruction is reported here, by the simulation, before anything is sent.
  const { context } = await client.signTransaction(instructions);
  const { signature, transactionBase64 } = context;
  if (!signature) throw new Error("The fee payer did not sign the transaction.");
  const lifetime = context.transaction.lifetimeConstraint as { lastValidBlockHeight?: bigint };

  const broadcast = () =>
    client.rpc
      .sendTransaction(transactionBase64, {
        encoding: "base64",
        // Already simulated while signing; the node does not need to do it again.
        skipPreflight: true,
        // Re-broadcasting is done here, so that it stops as soon as the status is known.
        maxRetries: 0n,
      })
      .send();

  await broadcast();
  for (let attempt = 1; ; attempt++) {
    await sleep(POLL_MS);
    const {
      value: [status],
    } = await client.rpc.getSignatureStatuses([signature]).send();
    if (status?.err) throw new TransactionFailedError(signature, status.err);
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") {
      return { context: { signature } };
    }
    if (attempt % RESEND_EVERY === 0) {
      if (lifetime.lastValidBlockHeight !== undefined) {
        const height = await client.rpc.getBlockHeight({ commitment: "confirmed" }).send();
        if (height > lifetime.lastValidBlockHeight) throw new TransactionExpiredError(signature);
      }
      // Not seen yet: hand it to the leader again. A duplicate is ignored by the cluster.
      await broadcast().catch(() => undefined);
    }
  }
}
