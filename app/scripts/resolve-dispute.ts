/**
 * Arbiter tool: rules on a disputed promise from the command line.
 *
 *   pnpm script resolve-dispute <post address> creator      # proof stands: creator is paid
 *   pnpm script resolve-dispute <post address> supporters   # promise broken: refunds + bond
 *
 * The signer must be the arbiter stored in the program config (the deployer by default).
 * The same action is available in the web app when the arbiter's wallet is connected.
 */
import { address } from "@solana/kit";

import { fetchPost, PostStatus } from "../src/generated/vouch";
import { resolveDispute } from "../src/lib/solana/actions";
import { explorerTxUrl } from "../src/lib/solana/deployment";
import { sendAndConfirm } from "../src/lib/solana/send";
import { createDeployerClient } from "./lib";

const [postArg, sideArg] = process.argv.slice(2);
if (!postArg || (sideArg !== "creator" && sideArg !== "supporters")) {
  console.error("Usage: pnpm script resolve-dispute <post address> <creator|supporters>");
  process.exit(1);
}

const client = await createDeployerClient();
const postAddress = address(postArg);
const post = await fetchPost(client.rpc, postAddress);
if (post.data.status !== PostStatus.Disputed) {
  console.error(`Post is not disputed (status: ${PostStatus[post.data.status]}).`);
  process.exit(1);
}

const instructions = await resolveDispute(
  client.payer,
  { address: postAddress, creator: post.data.creator },
  sideArg === "creator",
);
const result = await sendAndConfirm(client, instructions);
console.log(
  sideArg === "creator"
    ? "Ruled for the creator: the escrow and the bond are theirs to claim."
    : "Ruled for the supporters: refunds are open and the bond is split between them.",
);
console.log(explorerTxUrl(result.context.signature));
