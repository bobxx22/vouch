import type { PostDto } from "./types";

/**
 * Plain-language money rules, shared by the app and the Blink endpoints so that a supporter
 * reads the same sentence wherever they are about to send money.
 */

function usd(base: string): string {
  const value = BigInt(base);
  const whole = (value / 1_000_000n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const cents = (value % 1_000_000n) / 10_000n;
  return cents === 0n ? `$${whole}` : `$${whole}.${cents.toString().padStart(2, "0")}`;
}

function creatorOf(post: PostDto): string {
  return post.author.username
    ? `@${post.author.username}`
    : `${post.creator.slice(0, 4)}…${post.creator.slice(-4)}`;
}

/**
 * One or two sentences that tell a supporter exactly what happens to their money.
 * Shown before every contribution, so there are no surprises after signing.
 */
export function escrowRule(post: PostDto): string {
  const creator = creatorOf(post);
  switch (post.kind) {
    case "ask":
      return post.fundingMode === "allOrNothing"
        ? `Your USDC is locked in escrow. If the goal of ${usd(post.goalAmount)} is not reached by the deadline, you take all of it back yourself.`
        : `Your USDC goes into the post's escrow and ${creator} can claim it at any time. This kind of ask does not refund.`;
    case "promise":
      return `Your USDC stays in escrow until ${creator} proves the work and supporters accept it. If the promise breaks, you get all of it back plus a share of the ${usd(post.bondAmount)} bond.`;
    case "auction":
      return `This is a paid vote, not a bet: your USDC adds weight to the option you pick, and all of it goes to ${creator} when the wheel stops. Backers win nothing. If the auction is cancelled you get a refund.`;
  }
}
