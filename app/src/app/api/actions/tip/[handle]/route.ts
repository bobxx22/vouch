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
import { resolveUsername } from "@/lib/server/chain";
import { getProfileDto } from "@/lib/server/profiles";
import type { ProfileDto } from "@/lib/shared/types";
import { tip } from "@/lib/solana/actions";

const MIN_AMOUNT = 10_000n;

/** Resolves `@username` through the on-chain username record, or accepts a wallet address. */
async function loadProfile(ctx: RouteContext<"/api/actions/tip/[handle]">): Promise<ProfileDto> {
  const handle = decodeURIComponent((await ctx.params).handle).replace(/^@/, "");
  const wallet = isAddress(handle) ? handle : await resolveUsername(handle.toLowerCase());
  if (!wallet) throw new ActionFailure("Nobody has claimed this name on Vouch.", 404);
  const profile = await getProfileDto(wallet);
  if (!profile.onChain) {
    throw new ActionFailure("This wallet has no Vouch profile yet, so it can't receive tips.", 404);
  }
  return profile;
}

export const GET = actionRoute(
  async (request: Request, ctx: RouteContext<"/api/actions/tip/[handle]">) => {
    const profile = await loadProfile(ctx);
    const origin = publicOrigin(request);
    const base = `${origin}/api/actions/tip/${profile.username}`;

    const actions: LinkedAction[] = [
      ...["1", "5", "20"].map(
        (amount): LinkedAction => ({
          type: "transaction",
          label: `$${amount}`,
          href: `${base}?amount=${amount}`,
        }),
      ),
      {
        type: "transaction",
        label: "Tip",
        href: `${base}?amount={amount}`,
        parameters: [
          { name: "amount", label: "Amount in USDC", required: true, type: "number", min: 0.01 },
        ],
      },
    ];

    const description: ActionDescription = {
      type: "action",
      icon: `${origin}/api/card/profile/${profile.username}`,
      title: `Tip ${profile.displayName ?? `@${profile.username}`}`,
      description: `${
        profile.bio ? `${profile.bio} ` : ""
      }Tips go straight to @${profile.username}'s wallet in USDC and count on-chain towards their supporter-only stories on Vouch.`,
      label: "Tip",
      links: { actions },
    };
    return actionJson(description);
  },
);

export const POST = actionRoute(
  async (request: Request, ctx: RouteContext<"/api/actions/tip/[handle]">) => {
    const profile = await loadProfile(ctx);
    const account = await readActionAccount(request);
    const amount = parseActionAmount(new URL(request.url).searchParams.get("amount"));

    if (account === profile.wallet) throw new ActionFailure("You can't tip yourself.");
    if (amount < MIN_AMOUNT) throw new ActionFailure(`The minimum is ${formatActionUsd(MIN_AMOUNT)}.`);

    const origin = publicOrigin(request);
    const balance = await usdcBalanceOf(account);
    if (balance < amount) {
      throw new ActionFailure(
        `This wallet holds ${formatActionUsd(balance)} of test USDC. Get more at ${origin}/faucet and try again.`,
      );
    }

    const transaction = await buildActionTransaction(account, (signer) =>
      tip(signer, profile.wallet as Address, amount),
    );
    return actionJson({
      type: "transaction",
      transaction,
      message: `${formatActionUsd(amount)} tip to @${profile.username}`,
      links: {
        next: completedAction(
          `${origin}/api/card/profile/${profile.username}`,
          `${formatActionUsd(amount)} sent to @${profile.username}`,
          `It counts towards their supporter-only stories. See them at ${origin}/u/${profile.username}`,
        ),
      },
    });
  },
);

export const OPTIONS = async () => actionOptions();
