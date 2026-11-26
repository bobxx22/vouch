import { type Address, isAddress } from "@solana/kit";

import {
  type ActionDescription,
  ActionFailure,
  actionJson,
  actionOptions,
  actionRoute,
  buildActionTransaction,
  completedAction,
  formatActionUsd,
  type LinkedAction,
  parseActionAmount,
  publicOrigin,
  readActionAccount,
  usdcBalanceOf,
} from "@/lib/server/actions";
import { getPostDto } from "@/lib/server/posts";
import { escrowRule } from "@/lib/shared/rules";
import type { PostDto } from "@/lib/shared/types";
import { contribute } from "@/lib/solana/actions";

/** 0.01 USDC: the program's minimum for asks and promises. */
const MIN_AMOUNT = 10_000n;

const VERB: Record<PostDto["kind"], string> = {
  ask: "Back",
  promise: "Fund",
  auction: "Vote",
};

async function loadPost(ctx: RouteContext<"/api/actions/contribute/[post]">): Promise<PostDto> {
  const { post: address } = await ctx.params;
  if (!isAddress(address)) throw new ActionFailure("This link does not point to a post.", 404);
  const post = await getPostDto(address);
  if (!post) throw new ActionFailure("This post does not exist on Solana devnet.", 404);
  return post;
}

function isOpen(post: PostDto): boolean {
  return post.status === "active" && Math.floor(Date.now() / 1000) < post.deadlineTs;
}

function handle(post: PostDto): string {
  return post.author.username ? `@${post.author.username}` : `${post.creator.slice(0, 4)}…${post.creator.slice(-4)}`;
}

function summary(post: PostDto): string {
  if (post.kind === "auction") {
    const pot = (post.auction?.options ?? []).reduce((sum, option) => sum + BigInt(option.amount), 0n);
    return `${formatActionUsd(pot)} in the pot.`;
  }
  return `${formatActionUsd(post.raisedAmount)} of ${formatActionUsd(post.goalAmount)} raised.`;
}

/** Describes the post and the buttons a Blink client should draw for it. */
export const GET = actionRoute(
  async (request: Request, ctx: RouteContext<"/api/actions/contribute/[post]">) => {
    const post = await loadPost(ctx);
    const origin = publicOrigin(request);
    const base = `${origin}/api/actions/contribute/${post.address}`;
    const open = isOpen(post);

    let actions: LinkedAction[];
    if (post.kind === "auction") {
      const minimum = Number(BigInt(post.auction?.minContribution ?? "0")) / 1e6;
      actions = [
        {
          type: "transaction",
          label: "Vote with USDC",
          href: `${base}?option={option}&amount={amount}`,
          parameters: [
            {
              name: "option",
              label: "Option",
              required: true,
              type: "select",
              options: (post.auction?.options ?? []).map((option, index) => ({
                label: `${option.label} (${formatActionUsd(option.amount)})`,
                value: index.toString(),
                selected: index === 0,
              })),
            },
            {
              name: "amount",
              label: "Amount in USDC",
              required: true,
              type: "number",
              min: Math.max(minimum, 0.01),
            },
          ],
        },
      ];
    } else {
      actions = [
        ...["5", "20", "50"].map(
          (amount): LinkedAction => ({
            type: "transaction",
            label: `$${amount}`,
            href: `${base}?amount=${amount}`,
          }),
        ),
        {
          type: "transaction",
          label: VERB[post.kind],
          href: `${base}?amount={amount}`,
          parameters: [
            { name: "amount", label: "Amount in USDC", required: true, type: "number", min: 0.01 },
          ],
        },
      ];
    }

    const description: ActionDescription = {
      type: "action",
      icon: `${origin}/api/card/post/${post.address}`,
      title: post.title,
      description: `${handle(post)} on Vouch. ${summary(post)} ${escrowRule(post)}`,
      label: open ? VERB[post.kind] : "Closed",
      disabled: !open,
      links: open ? { actions } : undefined,
      error: open ? undefined : { message: "This post is no longer open for contributions." },
    };
    return actionJson(description);
  },
);

/** Builds the contribution for the wallet that pressed the button. Nothing is signed here. */
export const POST = actionRoute(
  async (request: Request, ctx: RouteContext<"/api/actions/contribute/[post]">) => {
    const post = await loadPost(ctx);
    const account = await readActionAccount(request);
    const params = new URL(request.url).searchParams;
    const amount = parseActionAmount(params.get("amount"));

    if (!isOpen(post)) throw new ActionFailure("This post is no longer open for contributions.");
    if (account === post.creator) throw new ActionFailure("You can't back your own post.");

    let option: { index: number } | undefined;
    let minimum = MIN_AMOUNT;
    if (post.kind === "auction") {
      const index = Number(params.get("option"));
      const options = post.auction?.options ?? [];
      if (!Number.isInteger(index) || index < 0 || index >= options.length) {
        throw new ActionFailure("Pick one of the options.");
      }
      option = { index };
      minimum = BigInt(post.auction?.minContribution ?? "0");
      if (minimum < MIN_AMOUNT) minimum = MIN_AMOUNT;
    }
    if (amount < minimum) throw new ActionFailure(`The minimum is ${formatActionUsd(minimum)}.`);

    const origin = publicOrigin(request);
    const balance = await usdcBalanceOf(account);
    if (balance < amount) {
      throw new ActionFailure(
        `This wallet holds ${formatActionUsd(balance)} of test USDC. Get more at ${origin}/faucet and try again.`,
      );
    }

    const transaction = await buildActionTransaction(account, (signer) =>
      contribute(
        signer,
        { address: post.address as Address, creator: post.creator as Address },
        amount,
        option,
      ),
    );

    const where =
      post.kind === "ask" && post.fundingMode === "keepWhatYouRaise"
        ? "It is in the post's vault for the creator to claim."
        : "It sits in escrow under the program's rules.";
    return actionJson({
      type: "transaction",
      transaction,
      message: `${formatActionUsd(amount)} to "${post.title}"`,
      links: {
        next: completedAction(
          `${origin}/api/card/post/${post.address}`,
          `${formatActionUsd(amount)} sent`,
          `${where} Follow it at ${origin}/p/${post.address}`,
        ),
      },
    });
  },
);

export const OPTIONS = async () => actionOptions();
