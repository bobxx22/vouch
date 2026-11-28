"use client";

/* eslint-disable @next/next/no-img-element */
import { address as toAddress } from "@solana/kit";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Heart, Share2, Users } from "lucide-react";

import { useRealtime } from "@/lib/client/realtime";
import { CHANNELS } from "@/lib/shared/realtime";

import { PayWithPhone } from "./pay-with-phone";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AuctionPanel } from "@/components/auction/auction-panel";
import { ShareSheet } from "@/components/profile/share-sheet";
import { PromisePanel } from "@/components/promise/promise-panel";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Countdown, EmptyState, ExplorerLink, inputClass, Skeleton } from "@/components/ui/misc";
import { Progress } from "@/components/ui/progress";
import { Sheet } from "@/components/ui/sheet";
import { AppLink as Link, SafeText } from "@/components/ui/sensitive";
import { api, ApiClientError } from "@/lib/client/api";
import { apiErrorMessage } from "@/lib/client/errors";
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
import { useT } from "@/lib/client/i18n";
import {
  acceptsMoney,
  auctionPot,
  isRefundable,
  moneyRule,
  useConfig,
  usePost,
  useSupporters,
} from "@/lib/client/posts";
import type { PostDto } from "@/lib/shared/types";
import { cancelPost, claim, refund } from "@/lib/solana/actions";
import { vaultPda } from "@/lib/solana/pdas";
import { useStreamer } from "@/lib/client/streamer";

import { ContributeSheet } from "./contribute-sheet";
import { FundingFigure, KIND_GLOW, KindTag, StatusTag } from "./post-bits";

/**
 * A post page. The address comes from the route, or from `address` when the page is shown under
 * a streamer-mode pseudonym (`/s/<token>`), whose route says nothing about the post.
 */
export function PostView({ address }: { address?: string } = {}) {
  const params = useParams<{ address?: string }>();
  const postAddress = address ?? params.address;
  const { address: wallet } = useWallet();
  const query = usePost(postAddress, wallet);
  const config = useConfig();
  // Live updates of this post: money, comments and status changes refetch what they changed.
  const liveQueries = useQueryClient();
  useRealtime(postAddress ? CHANNELS.post(postAddress) : null, () => {
    for (const key of ["post", "supporters", "comments", "history", "proof"]) {
      void liveQueries.invalidateQueries({ queryKey: [key, postAddress] });
    }
  });
  const now = useNow();
  const t = useT();
  const streamer = useStreamer();

  const [contributeOpen, setContributeOpen] = useState(false);
  const [option, setOption] = useState<number | undefined>(undefined);

  // A link to "#comments" (the feed's comment button) lands on the comments once the post,
  // which streams in after the page, is on screen.
  const loaded = Boolean(query.data);
  useEffect(() => {
    if (!loaded || window.location.hash !== "#comments") return;
    document.getElementById("comments")?.scrollIntoView({ block: "start" });
  }, [loaded]);

  if (query.isLoading) {
    return (
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Skeleton className="aspect-[4/3] w-full rounded-2xl" />
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    );
  }
  if (query.error || !query.data) {
    const missing = query.error instanceof ApiClientError && query.error.status === 404;
    return (
      <EmptyState
        title={missing ? t.post.missingTitle : t.post.loadErrorTitle}
        action={
          <Link href="/" className="rounded-full">
            <Button variant="secondary" tabIndex={-1}>
              {t.common.backToFeed}
            </Button>
          </Link>
        }
      >
        {missing ? t.post.missingBody : t.common.networkDown}
      </EmptyState>
    );
  }

  const { post, contribution } = query.data;
  const isCreator = wallet === post.creator;
  const isArbiter = Boolean(wallet) && wallet === config.data?.arbiter;
  const open = acceptsMoney(post, now || undefined);
  // Streamer mode: no picture or video of a post (it may show who is asking).
  const media = streamer ? undefined : post.content?.media[0];

  const openContribute = (index?: number) => {
    setOption(index);
    setContributeOpen(true);
  };

  const glow = KIND_GLOW[post.kind];

  return (
    <article className="relative isolate">
      {/* The colour of the kind, as a soft light behind the title (the same glow a post
          without a picture wears in the grid), so a page says what it is before it is read. */}
      {media ? null : (
        <div
          className="pointer-events-none absolute -top-24 -left-28 -z-10 h-[460px] w-[min(760px,100vw)] max-lg:-left-4"
          style={{
            background: `radial-gradient(closest-side, rgb(${glow.colour} / ${glow.strength * 0.42}) 0%, rgb(${glow.colour} / ${glow.strength * 0.12}) 55%, transparent 100%)`,
          }}
          aria-hidden
        />
      )}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="min-w-0">
          {media ? (
            <div className="relative mb-7 overflow-hidden rounded-2xl border border-line bg-section">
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
          <h1 className="display mt-4 text-[34px] text-balance wrap-anywhere sm:text-[52px]">
            <SafeText text={post.title} />
          </h1>

          <Link
            href={`/u/${post.author.username ?? post.author.wallet}`}
            className="mt-6 inline-flex max-w-full items-center gap-3 rounded-lg"
          >
            <Avatar author={post.author} size={40} />
            <span>
              <span className="block font-medium">{nameOf(post.author)}</span>
              <span className="block text-[13px] text-muted">
                {/* Without a display name the line above already is the handle. */}
                {post.author.displayName ? `${handleOf(post.author)} · ` : null}
                {timeAgo(post.createdTs)}
              </span>
            </span>
          </Link>

          {post.content?.description ? (
            <p className="mt-6 max-w-2xl text-[17px] leading-relaxed wrap-anywhere whitespace-pre-line text-ink/85">
              <SafeText text={post.content.description} />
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

      <div className="mt-10 flex flex-col gap-10">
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
  const t = useT();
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
        claimLabel = t.post.claim(formatUsd(claimable));
      } else if (post.status === "active" && post.fundingMode === "allOrNothing" && goalReached) {
        claimLabel = t.post.claimAndClose(formatUsd(claimable));
      } else if (post.status === "succeeded") {
        claimLabel = claimable > 0n ? t.post.claim(formatUsd(claimable)) : t.post.closeAsk;
      }
    } else if (post.kind === "promise") {
      if (post.status === "succeeded") claimLabel = t.post.claim(formatUsd(claimable + bond));
      else if (isRefundable(post) && !post.bondSlashed && !post.bondReturned && bond > 0n) {
        claimLabel = t.post.takeBackBond(formatUsd(bond));
      }
    } else if (post.status === "succeeded") {
      claimLabel = t.post.claim(formatUsd(claimable));
    }
  }

  // ---- whether (and how) the creator can cancel -------------------------------
  let cancelLabel: string | null = null;
  let cancelWarning = "";
  if (isCreator) {
    if (post.kind === "ask" && post.status === "active" && BigInt(post.claimedAmount) === 0n) {
      cancelLabel = t.post.cancelAsk;
      cancelWarning = t.post.cancelAskWarning;
    } else if (post.kind === "auction" && post.status === "active") {
      cancelLabel = t.post.cancelAuction;
      cancelWarning = t.post.cancelAuctionWarning;
    } else if (post.kind === "promise" && post.status === "active" && !goalReached) {
      cancelLabel = t.post.cancelPromise;
      cancelWarning = t.post.cancelPromiseWarning;
    } else if (post.kind === "promise" && (post.status === "active" || post.status === "delivering")) {
      cancelLabel = t.post.giveUp;
      cancelWarning = t.post.giveUpWarning(formatUsd(bond));
    }
  }

  const doClaim = () =>
    tx.send((signer) => claim(signer, postAddress), {
      pending: t.post.claiming,
      success: t.post.claimed,
      invalidate,
    });

  const doRefund = () =>
    tx.send(
      (signer) =>
        refund(signer, { address: postAddress, creator: toAddress(post.creator) }, signer.address),
      {
        pending: t.post.refunding,
        success: t.post.refunded(formatUsd(mine + bondShare)),
        invalidate,
      },
    );

  const doCancel = async () => {
    const signature = await tx.send((signer) => cancelPost(signer, postAddress), {
      pending: t.post.cancelling,
      success: t.post.cancelled,
      successDescription: t.post.refundsOpen,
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
      toast.error(apiErrorMessage(error, t.post.likeFailed));
    }
  };

  return (
    <aside
      // From 1280px the wallet floats over this corner: the panel starts below it, as the
      // feed's right column does (narrower windows start the whole page below it).
      className="overflow-hidden rounded-2xl border border-line bg-section [--cell-bg:var(--color-section)] lg:sticky lg:top-20 xl:mt-14"
      aria-label={t.post.fundingAria}
    >
      <div className="p-5">
        <FundingFigure post={post} />
        {post.kind !== "auction" ? (
          <Progress
            className="mt-4"
            percent={percentOf(post.raisedAmount, post.goalAmount)}
            tone="gradient"
            height={8}
            label={t.post.funded}
          />
        ) : null}

        <dl className="cells mt-5 grid-cols-2 border-y border-line">
          <div className="py-3.5 pr-3">
            <dt className="eyebrow text-faint">{t.post.supporters}</dt>
            <dd className="stat mt-2 text-xl">{formatCount(post.supporterCount)}</dd>
          </div>
          <div className="py-3.5 pl-4">
            <dt className="eyebrow text-faint">{open ? t.post.closesIn : t.post.closed}</dt>
            <dd className="stat mt-2 text-xl">
              {open ? <Countdown to={post.deadlineTs} /> : formatDateTime(post.deadlineTs)}
            </dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-col gap-3">
          {!isCreator && open ? (
            <Button full size="lg" arrow onClick={onContribute}>
              {post.kind === "auction"
                ? t.post.backOption
                : post.kind === "promise"
                  ? t.post.fundPromise
                  : t.common.support}
            </Button>
          ) : null}

          {!isCreator && isRefundable(post) && mine > 0n ? (
            <>
              <Button full size="lg" loading={tx.pending} onClick={doRefund}>
                {t.post.takeBack(formatUsd(mine + bondShare))}
              </Button>
              <p className="text-[13px] leading-snug text-muted">
                {t.post.stillInEscrow(formatUsd(mine), bondShare > 0n ? formatUsd(bondShare) : null)}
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
              {t.post.youPutIn(
                <span className="nums font-medium text-ink">{formatUsd(mine)}</span>,
              )}
            </p>
          ) : null}

          {post.status === "paid" ? (
            <p className="text-[14px] text-muted">
              {t.post.paidOut(
                <span className="nums font-medium text-ink">{formatUsd(post.claimedAmount)}</span>,
                handleOf(post.author),
              )}
            </p>
          ) : null}
        </div>
      </div>

      <div className="border-t border-line p-5">
        <p className="eyebrow flex items-center gap-2 text-faint">
          <span className="size-1.5 shrink-0 rounded-full bg-green" aria-hidden />
          {t.common.theMoney}
        </p>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">{moneyRule(t, post)}</p>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line p-5">
        <button
          type="button"
          onClick={like}
          className="pressable inline-flex items-center gap-1.5 rounded-sm text-[13px] font-medium text-muted hover:text-ink"
        >
          <Heart className="size-4" aria-hidden />
          <span className="nums">{formatCount(post.likes)}</span>
          <span className="sr-only">{t.post.likesToggle}</span>
        </button>
        <button
          type="button"
          onClick={() => setShareOpen(true)}
          className="pressable inline-flex items-center gap-1.5 rounded-sm text-[13px] font-medium text-muted hover:text-ink"
        >
          <Share2 className="size-4" aria-hidden />
          {t.common.share}
        </button>
        <PayWithPhone target={{ kind: "post", post }} appearance="row" />
        <ExplorerLink value={post.address}>{t.post.postAccount}</ExplorerLink>
        {vault.data ? <ExplorerLink value={vault.data}>{t.post.escrowVault}</ExplorerLink> : null}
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
        title={cancelLabel ?? t.common.cancel}
        description={cancelWarning}
        footer={
          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setConfirmCancel(false)}>
              {t.post.keepIt}
            </Button>
            <Button variant="danger" className="flex-1" loading={tx.pending} onClick={doCancel}>
              {cancelLabel}
            </Button>
          </div>
        }
      >
        <p className="text-[15px] leading-relaxed text-muted">
          {post.kind === "auction"
            ? t.post.inPotNow(formatUsd(auctionPot(post)))
            : t.post.raisedSoFar(formatUsd(post.raisedAmount))}
        </p>
      </Sheet>

      <ShareSheet
        open={shareOpen}
        onOpenChange={setShareOpen}
        title={t.post.shareTitle}
        path={`/p/${post.address}`}
        action={`/api/actions/contribute/${post.address}`}
        actionLabel={post.kind === "auction" ? t.post.blinkVote : t.post.blinkBack}
      />
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Supporters
// ---------------------------------------------------------------------------

function Supporters({ post }: { post: PostDto }) {
  const supporters = useSupporters(post.address);
  const t = useT();
  return (
    <section aria-label={t.post.supporters}>
      <h2 className="display flex items-center gap-2.5 text-[22px]">
        <Users className="size-[18px] shrink-0 text-muted" aria-hidden />
        {t.post.supporters}
      </h2>
      {supporters.isLoading ? (
        <Skeleton className="mt-4 h-24 w-full" />
      ) : !supporters.data?.length ? (
        <p className="mt-4 text-[15px] text-muted">
          {post.refundedAmount !== "0" ? t.post.everyoneRefunded : t.post.noSupporters}
        </p>
      ) : (
        <ul className="mt-4 flex flex-col border-t border-line">
          {supporters.data.slice(0, 12).map((supporter) => (
            <li key={supporter.wallet} className="flex items-center gap-3 border-b border-line py-3">
              <Avatar author={supporter.author} size={32} />
              <Link
                href={`/u/${supporter.author.username ?? supporter.wallet}`}
                className="min-w-0 flex-1 truncate rounded-sm font-medium hover:underline"
              >
                {handleOf(supporter.author, "supporter")}
              </Link>
              <span className="stat text-lg">{formatUsd(supporter.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[12px] text-faint">{t.post.supportersNote}</p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

function Comments({ post }: { post: PostDto }) {
  const queryClient = useQueryClient();
  const ensureSession = useEnsureSession();
  const t = useT();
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
      toast.error(t.post.commentFailed, {
        description: apiErrorMessage(error, t.common.tryAgain),
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <section aria-label={t.post.comments} id="comments" className="scroll-mt-24">
      <h2 className="display text-[22px]">{t.post.comments}</h2>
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
          placeholder={t.post.commentPlaceholder}
          aria-label={t.post.commentAria}
          enterKeyHint="send"
          className={inputClass}
        />
        <Button type="submit" variant="secondary" loading={sending} disabled={!body.trim()}>
          {t.post.commentSend}
        </Button>
      </form>
      {comments.data?.length ? (
        <ul className="mt-5 flex flex-col gap-5">
          {comments.data.map((comment) => (
            <li key={comment.id} className="flex gap-3">
              <Avatar author={comment.author} size={32} />
              <div className="min-w-0">
                <p className="text-[13px]">
                  <span className="font-medium">{handleOf(comment.author, "member")}</span>{" "}
                  <span className="text-faint">{timeAgo(comment.createdAt)}</span>
                </p>
                <p className="mt-0.5 text-[15px] leading-relaxed wrap-anywhere whitespace-pre-line">
                  <SafeText text={comment.body} />
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-[15px] text-muted">{t.post.noComments}</p>
      )}
    </section>
  );
}
