"use client";

/* eslint-disable @next/next/no-img-element */
import { address as toAddress } from "@solana/kit";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Heart, Share2, Users } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { AuctionPanel } from "@/components/auction/auction-panel";
import { ShareSheet } from "@/components/profile/share-sheet";
import { PromisePanel } from "@/components/promise/promise-panel";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Countdown, EmptyState, ExplorerLink, inputClass, Skeleton } from "@/components/ui/misc";
import { Progress } from "@/components/ui/progress";
import { Sheet } from "@/components/ui/sheet";
import { api, ApiClientError } from "@/lib/client/api";
import {
  formatCount,
  formatDateTime,
  formatUsd,
  handleOf,
  nameOf,
  percentOf,
  timeAgo,
} from "@/lib/client/format";
import { useEnsureSession, useNow, useTx, useWallet } from "@/lib/client/hooks";
import {
  acceptsMoney,
  auctionPot,
  escrowRule,
  isRefundable,
  useConfig,
  usePost,
  useSupporters,
} from "@/lib/client/posts";
import type { PostDto } from "@/lib/shared/types";
import { cancelPost, claim, refund } from "@/lib/solana/actions";
import { vaultPda } from "@/lib/solana/pdas";

import { ContributeSheet } from "./contribute-sheet";
import { FundingFigure, KindTag, StatusTag } from "./post-bits";

export function PostView() {
  const { address: postAddress } = useParams<{ address: string }>();
  const { address: wallet } = useWallet();
  const query = usePost(postAddress, wallet);
  const config = useConfig();
  const now = useNow();

  const [contributeOpen, setContributeOpen] = useState(false);
  const [option, setOption] = useState<number | undefined>(undefined);

  if (query.isLoading) {
    return (
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Skeleton className="aspect-[4/3] w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }
  if (query.error || !query.data) {
    const missing = query.error instanceof ApiClientError && query.error.status === 404;
    return (
      <EmptyState
        title={missing ? "This post does not exist." : "The post could not be loaded."}
        action={
          <Link href="/">
            <Button variant="secondary">Back to the feed</Button>
          </Link>
        }
      >
        {missing
          ? "The link may be wrong, or the post was created on another network."
          : "The network did not answer. Reload the page to try again."}
      </EmptyState>
    );
  }

  const { post, contribution } = query.data;
  const isCreator = wallet === post.creator;
  const isArbiter = Boolean(wallet) && wallet === config.data?.arbiter;
  const open = acceptsMoney(post, now || undefined);
  const media = post.content?.media[0];

  const openContribute = (index?: number) => {
    setOption(index);
    setContributeOpen(true);
  };

  return (
    <article>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="min-w-0">
          {media ? (
            <div className="relative mb-6 overflow-hidden border border-line bg-section">
              {media.kind === "image" ? (
                <img src={media.url} alt="" className="max-h-[520px] w-full object-cover" />
              ) : (
                <video src={media.url} controls playsInline className="max-h-[520px] w-full" />
              )}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <KindTag kind={post.kind} />
            <StatusTag post={post} />
          </div>
          <h1 className="display mt-4 text-[34px] text-balance wrap-anywhere sm:text-5xl">{post.title}</h1>

          <Link
            href={`/u/${post.author.username ?? post.author.wallet}`}
            className="mt-5 inline-flex items-center gap-3 outline-none"
          >
            <Avatar author={post.author} size={40} />
            <span>
              <span className="block font-semibold">{nameOf(post.author)}</span>
              <span className="block text-[13px] text-muted">
                {/* Without a display name the line above already is the handle. */}
                {post.author.displayName ? `${handleOf(post.author)} · ` : null}
                {timeAgo(post.createdTs)}
              </span>
            </span>
          </Link>

          {post.content?.description ? (
            <p className="mt-6 max-w-2xl text-[17px] leading-relaxed wrap-anywhere whitespace-pre-line text-ink/90">
              {post.content.description}
            </p>
          ) : null}
        </div>

        <MoneyPanel
          post={post}
          isCreator={isCreator}
          open={open}
          contribution={contribution}
          onContribute={() => openContribute()}
        />
      </div>

      <div className="mt-10 flex flex-col gap-8">
        {post.kind === "auction" && post.auction ? (
          <AuctionPanel post={post} isCreator={isCreator} onBack={openContribute} />
        ) : null}
        {post.kind === "promise" ? (
          <PromisePanel post={post} isCreator={isCreator} isArbiter={isArbiter} contribution={contribution} />
        ) : null}

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
          <Supporters post={post} />
          <Comments post={post} />
        </div>
      </div>

      <ContributeSheet
        post={post}
        open={contributeOpen}
        onOpenChange={setContributeOpen}
        initialOption={option}
      />
    </article>
  );
}

// ---------------------------------------------------------------------------
// Money panel: the figures and the one action that fits the viewer and the state
// ---------------------------------------------------------------------------

function MoneyPanel({
  post,
  isCreator,
  open,
  contribution,
  onContribute,
}: {
  post: PostDto;
  isCreator: boolean;
  open: boolean;
  contribution: { amount: string; approved: boolean } | null;
  onContribute: () => void;
}) {
  const tx = useTx();
  const queryClient = useQueryClient();
  const ensureSession = useEnsureSession();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const postAddress = toAddress(post.address);
  const invalidate = [["post", post.address], ["feed"], ["supporters", post.address], ["support"], ["profile"]];

  const raised = BigInt(post.raisedAmount);
  const claimable = raised - BigInt(post.claimedAmount) - BigInt(post.refundedAmount);
  const bond = BigInt(post.bondAmount);
  const goalReached = raised >= BigInt(post.goalAmount);
  const mine = contribution ? BigInt(contribution.amount) : 0n;
  const bondShare = post.bondSlashed && raised > 0n ? (bond * mine) / raised : 0n;

  const vault = useQuery({
    queryKey: ["vault", post.address],
    queryFn: () => vaultPda(postAddress),
    staleTime: Infinity,
  });

  // ---- what the creator can claim right now ----------------------------------
  let claimLabel: string | null = null;
  if (isCreator) {
    if (post.kind === "ask") {
      if (post.status === "active" && post.fundingMode === "keepWhatYouRaise" && claimable > 0n) {
        claimLabel = `Claim ${formatUsd(claimable)}`;
      } else if (post.status === "active" && post.fundingMode === "allOrNothing" && goalReached) {
        claimLabel = `Claim ${formatUsd(claimable)} and close`;
      } else if (post.status === "succeeded") {
        claimLabel = claimable > 0n ? `Claim ${formatUsd(claimable)}` : "Close this ask";
      }
    } else if (post.kind === "promise") {
      if (post.status === "succeeded") claimLabel = `Claim ${formatUsd(claimable + bond)}`;
      else if (isRefundable(post) && !post.bondSlashed && !post.bondReturned && bond > 0n) {
        claimLabel = `Take back the ${formatUsd(bond)} bond`;
      }
    } else if (post.status === "succeeded") {
      claimLabel = `Claim ${formatUsd(claimable)}`;
    }
  }

  // ---- whether (and how) the creator can cancel -------------------------------
  let cancelLabel: string | null = null;
  let cancelWarning = "";
  if (isCreator) {
    if (post.kind === "ask" && post.status === "active" && BigInt(post.claimedAmount) === 0n) {
      cancelLabel = "Cancel this ask";
      cancelWarning = "Supporters will be able to take all their money back. This cannot be undone.";
    } else if (post.kind === "auction" && post.status === "active") {
      cancelLabel = "Cancel this auction";
      cancelWarning = "Backers will be able to take all their money back. This cannot be undone.";
    } else if (post.kind === "promise" && post.status === "active" && !goalReached) {
      cancelLabel = "Cancel this promise";
      cancelWarning =
        "The goal is not reached yet, so cancelling is free: supporters are refunded and your bond comes back.";
    } else if (post.kind === "promise" && (post.status === "active" || post.status === "delivering")) {
      cancelLabel = "Give up on this promise";
      cancelWarning = `The promise is funded. Giving up refunds your supporters and hands them your ${formatUsd(bond)} bond. This cannot be undone.`;
    }
  }

  const doClaim = () =>
    tx.send((signer) => claim(signer, postAddress), {
      pending: "Claiming…",
      success: "Claimed to your wallet",
      invalidate,
    });

  const doRefund = () =>
    tx.send(
      (signer) =>
        refund(signer, { address: postAddress, creator: toAddress(post.creator) }, signer.address),
      {
        pending: "Taking your money back…",
        success: `${formatUsd(mine + bondShare)} returned to your wallet`,
        invalidate,
      },
    );

  const doCancel = async () => {
    const signature = await tx.send((signer) => cancelPost(signer, postAddress), {
      pending: "Cancelling…",
      success: "Post cancelled",
      successDescription: "Refunds are open",
      invalidate,
    });
    if (signature) setConfirmCancel(false);
  };

  const like = async () => {
    if (!(await ensureSession())) return;
    try {
      const current = queryClient.getQueriesData<{ liked: boolean }>({ queryKey: ["post", post.address] })[0]?.[1];
      await api.like(post.address, !(current?.liked ?? false));
      await queryClient.invalidateQueries({ queryKey: ["post", post.address] });
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : "Could not save your like");
    }
  };

  return (
    <aside className="border border-line bg-section lg:sticky lg:top-20" aria-label="Funding">
      <div className="p-5">
        <FundingFigure post={post} />
        {post.kind !== "auction" ? (
          <Progress
            className="mt-4"
            percent={percentOf(post.raisedAmount, post.goalAmount)}
            tone="gradient"
            height={12}
            label="Funded"
          />
        ) : null}

        <dl className="mt-5 grid grid-cols-2 gap-px bg-line">
          <div className="bg-section py-3 pr-3">
            <dt className="text-[12px] text-muted">Supporters</dt>
            <dd className="stat mt-1 text-xl">{formatCount(post.supporterCount)}</dd>
          </div>
          <div className="bg-section py-3 pl-3">
            <dt className="text-[12px] text-muted">{open ? "Closes in" : "Closed"}</dt>
            <dd className="stat mt-1 text-xl">
              {open ? <Countdown to={post.deadlineTs} /> : formatDateTime(post.deadlineTs)}
            </dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-col gap-3">
          {!isCreator && open ? (
            <Button full size="lg" onClick={onContribute}>
              {post.kind === "auction" ? "Back an option" : post.kind === "promise" ? "Fund this promise" : "Support"}
            </Button>
          ) : null}

          {!isCreator && isRefundable(post) && mine > 0n ? (
            <>
              <Button full size="lg" loading={tx.pending} onClick={doRefund}>
                Take back {formatUsd(mine + bondShare)}
              </Button>
              <p className="text-[13px] leading-snug text-muted">
                Your {formatUsd(mine)} is still in escrow
                {bondShare > 0n ? `, plus ${formatUsd(bondShare)} from the creator's bond` : ""}. Only
                you can receive it.
              </p>
            </>
          ) : null}

          {claimLabel ? (
            <Button full size="lg" loading={tx.pending} onClick={doClaim}>
              {claimLabel}
            </Button>
          ) : null}

          {mine > 0n && !isRefundable(post) ? (
            <p className="text-[13px] text-muted">
              You put in <span className="nums font-semibold text-ink">{formatUsd(mine)}</span>.
            </p>
          ) : null}

          {post.status === "paid" ? (
            <p className="text-[14px] text-muted">
              <span className="nums font-semibold text-ink">{formatUsd(post.claimedAmount)}</span> was
              paid out to {handleOf(post.author)}.
            </p>
          ) : null}
        </div>
      </div>

      <div className="border-t border-line p-5">
        <p className="text-[13px] font-semibold">What happens to the money</p>
        <p className="mt-1 text-[14px] leading-relaxed text-muted">{escrowRule(post)}</p>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line p-5">
        <button
          type="button"
          onClick={like}
          className="pressable inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted outline-none hover:text-ink focus-visible:text-ink"
        >
          <Heart className="size-4" aria-hidden />
          <span className="nums">{formatCount(post.likes)}</span>
          <span className="sr-only">likes. Toggle like.</span>
        </button>
        <button
          type="button"
          onClick={() => setShareOpen(true)}
          className="pressable inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted outline-none hover:text-ink focus-visible:text-ink"
        >
          <Share2 className="size-4" aria-hidden />
          Share
        </button>
        <ExplorerLink value={post.address}>Post account</ExplorerLink>
        {vault.data ? <ExplorerLink value={vault.data}>Escrow vault</ExplorerLink> : null}
      </div>

      {cancelLabel ? (
        <div className="border-t border-line p-5">
          <Button variant="ghost" size="sm" className="-ml-4" onClick={() => setConfirmCancel(true)}>
            {cancelLabel}
          </Button>
        </div>
      ) : null}

      <Sheet
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title={cancelLabel ?? "Cancel"}
        description={cancelWarning}
        footer={
          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setConfirmCancel(false)}>
              Keep it
            </Button>
            <Button variant="danger" className="flex-1" loading={tx.pending} onClick={doCancel}>
              {cancelLabel}
            </Button>
          </div>
        }
      >
        <p className="text-[15px] leading-relaxed text-muted">
          {post.kind === "auction"
            ? `${formatUsd(auctionPot(post))} is currently in the pot.`
            : `${formatUsd(post.raisedAmount)} has been raised so far.`}
        </p>
      </Sheet>

      <ShareSheet
        open={shareOpen}
        onOpenChange={setShareOpen}
        title="Share this post"
        path={`/p/${post.address}`}
        action={`/api/actions/contribute/${post.address}`}
        actionLabel={post.kind === "auction" ? "vote with USDC" : "back this post"}
      />
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Supporters
// ---------------------------------------------------------------------------

function Supporters({ post }: { post: PostDto }) {
  const supporters = useSupporters(post.address);
  return (
    <section aria-label="Supporters">
      <h2 className="display flex items-center gap-2 text-2xl">
        <Users className="size-5" aria-hidden />
        Supporters
      </h2>
      {supporters.isLoading ? (
        <Skeleton className="mt-4 h-24 w-full" />
      ) : !supporters.data?.length ? (
        <p className="mt-4 text-[15px] text-muted">
          {post.refundedAmount !== "0"
            ? "Everyone has taken their money back."
            : "No supporters yet. Be the first."}
        </p>
      ) : (
        <ul className="mt-4 flex flex-col">
          {supporters.data.slice(0, 12).map((supporter) => (
            <li key={supporter.wallet} className="flex items-center gap-3 border-b border-line py-3">
              <Avatar author={supporter.author} size={32} />
              <Link
                href={`/u/${supporter.author.username ?? supporter.wallet}`}
                className="min-w-0 flex-1 truncate font-semibold outline-none hover:underline focus-visible:underline"
              >
                {handleOf(supporter.author)}
              </Link>
              <span className="stat text-lg">{formatUsd(supporter.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[12px] text-faint">
        Read from the contribution accounts on-chain. Refunded contributions disappear from this list.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

function Comments({ post }: { post: PostDto }) {
  const queryClient = useQueryClient();
  const ensureSession = useEnsureSession();
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const comments = useQuery({
    queryKey: ["comments", post.address],
    queryFn: () => api.comments(post.address),
    refetchInterval: 8_000,
    select: (data) => data.comments,
  });

  const submit = async () => {
    const text = body.trim();
    if (!text) return;
    setSending(true);
    try {
      if (!(await ensureSession())) return;
      await api.addComment(post.address, text);
      setBody("");
      await queryClient.invalidateQueries({ queryKey: ["comments", post.address] });
    } catch (error) {
      toast.error("Comment not posted", {
        description: error instanceof ApiClientError ? error.message : "Try again.",
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <section aria-label="Comments">
      <h2 className="display text-2xl">Comments</h2>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <input
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={500}
          placeholder="Say something"
          aria-label="Your comment"
          enterKeyHint="send"
          className={inputClass}
        />
        <Button type="submit" variant="secondary" loading={sending} disabled={!body.trim()}>
          Post
        </Button>
      </form>
      {comments.data?.length ? (
        <ul className="mt-5 flex flex-col gap-5">
          {comments.data.map((comment) => (
            <li key={comment.id} className="flex gap-3">
              <Avatar author={comment.author} size={32} />
              <div className="min-w-0">
                <p className="text-[13px]">
                  <span className="font-semibold">{handleOf(comment.author)}</span>{" "}
                  <span className="text-faint">{timeAgo(comment.createdAt)}</span>
                </p>
                <p className="mt-0.5 text-[15px] leading-relaxed wrap-anywhere whitespace-pre-line">
                  {comment.body}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-[15px] text-muted">No comments yet.</p>
      )}
    </section>
  );
}
