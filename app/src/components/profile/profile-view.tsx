"use client";

import { address as toAddress } from "@solana/kit";
import { useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import {
  Ban,
  Ellipsis,
  HandCoins,
  Link2,
  Menu,
  Pencil,
  Plus,
  Settings,
  Share2,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useUi } from "@/app/providers";
import { KindTag, StatusTag } from "@/components/post/post-bits";
import { PostTile } from "@/components/post/post-tile";
import { StoryEditor } from "@/components/stories/story-editor";
import { StoryViewer } from "@/components/stories/story-viewer";
import { Avatar } from "@/components/ui/avatar";
import { Button, buttonClasses } from "@/components/ui/button";
import { AddressPill, EmptyState, Skeleton } from "@/components/ui/misc";
import { TitleTab } from "@/components/ui/title-tabs";
import {
  HiddenWhileStreaming,
  AppLink as Link,
  SafeText,
  Sensitive,
  useAppNavigate,
} from "@/components/ui/sensitive";
import { api, ApiClientError } from "@/lib/client/api";
import { describeError } from "@/lib/client/errors";
import { formatUsd, handleOf, nameOf } from "@/lib/client/format";
import { useEnsureSession, useSession, useTx, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { isRefundable, useFeed, useSupport } from "@/lib/client/posts";
import { useProfile } from "@/lib/client/profiles";
import { useStories } from "@/lib/client/stories";
import { useStreamer } from "@/lib/client/streamer";
import type { PostDto, ProfileDto } from "@/lib/shared/types";
import { refund } from "@/lib/solana/actions";

import { PayWithPhone } from "@/components/post/pay-with-phone";

import { BlockSheet } from "./block-sheet";
import { ClaimUsername } from "./claim-username";
import { EditProfileSheet } from "./edit-profile-sheet";
import { ProfileMetrics } from "./reputation";
import { SavedPosts } from "./saved-posts";
import { ShareSheet } from "./share-sheet";
import { TipSheet } from "./tip-sheet";

/**
 * A profile page. The handle comes from the route, or from `handle` when the page is shown under
 * a streamer-mode pseudonym (`/s/<token>`).
 */
export function ProfileView({ handle: given }: { handle?: string } = {}) {
  const params = useParams<{ handle?: string }>();
  const handle = decodeURIComponent(given ?? params.handle ?? "me");
  const navigate = useAppNavigate();
  const { address: wallet, ready } = useWallet();
  const { openWallet } = useUi();
  const t = useT();

  // "/u/me" is a shortcut to the connected wallet's profile.
  const isMe = handle === "me";
  const query = useProfile(isMe ? wallet : handle);
  const username = query.data?.profile.username;

  useEffect(() => {
    if (isMe && username) navigate.replace(`/u/${username}`);
  }, [isMe, username, navigate]);

  if (isMe && !wallet) {
    if (!ready) return <ProfileSkeleton />;
    return (
      <EmptyState
        title={t.profile.connectTitle}
        action={
          <div className="flex flex-wrap gap-2">
            <Button onClick={openWallet}>{t.common.connectWallet}</Button>
            {/* Phones have no rail, so this page is where Settings lives for them. */}
            <Link href="/settings" className={buttonClasses({ variant: "secondary", className: "gap-2 lg:hidden" })}>
              <Settings className="size-4" aria-hidden />
              {t.common.settings}
            </Link>
          </div>
        }
      >
        {t.profile.connectBody}
      </EmptyState>
    );
  }
  if (query.isLoading) return <ProfileSkeleton />;
  if (query.error || !query.data) {
    const missing = query.error instanceof ApiClientError && query.error.status === 404;
    return (
      <EmptyState
        title={missing ? t.profile.missingTitle : t.profile.loadErrorTitle}
        action={
          <Link href="/">
            <Button variant="secondary">{t.common.backToFeed}</Button>
          </Link>
        }
      >
        {missing ? t.profile.missingBody : t.common.networkDown}
      </EmptyState>
    );
  }

  return (
    <Profile
      profile={query.data.profile}
      following={query.data.following}
      blocked={query.data.blocked === true}
    />
  );
}

function ProfileSkeleton() {
  return (
    <div>
      <div className="flex items-center gap-5">
        <Skeleton className="size-24 shrink-0 rounded-full" />
        <div className="flex-1">
          <Skeleton className="h-9 w-56 max-w-full" />
          <Skeleton className="mt-3 h-4 w-40" />
        </div>
      </div>
      <Skeleton className="mt-8 h-20 w-full" />
      <Skeleton className="mt-8 h-64 w-full" />
    </div>
  );
}

function Profile({
  profile,
  following,
  blocked,
}: {
  profile: ProfileDto;
  following: boolean;
  /** The viewer blocked this profile. */
  blocked: boolean;
}) {
  const navigate = useAppNavigate();
  const queryClient = useQueryClient();
  const { address: wallet } = useWallet();
  const t = useT();
  const session = useSession();
  const ensureSession = useEnsureSession();

  const isOwn = wallet === profile.wallet;
  const streamer = useStreamer();
  const posts = useFeed({ creator: profile.wallet });
  const stories = useStories(profile.wallet, session.wallet);
  const mySupport = useSupport(!isOwn ? wallet : undefined, profile.wallet);
  const supportTotal = BigInt(mySupport.data?.supportTotal ?? "0");

  const [tab, setTab] = useState<"posts" | "backing" | "saved">("posts");
  const [tipOpen, setTipOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [storiesOpen, setStoriesOpen] = useState(false);
  const [composing, setComposing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  const storyCount = stories.data?.length ?? 0;
  const hasUnseen = Boolean(stories.data?.some((story) => !story.seen));

  const toggleFollow = async () => {
    setFollowBusy(true);
    try {
      if (!(await ensureSession())) return;
      await api.follow(profile.wallet, !following);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["profile"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({ queryKey: ["stories"] }),
        queryClient.invalidateQueries({ queryKey: ["feed"] }),
      ]);
    } catch (error) {
      toast.error(following ? t.profile.unfollowFailed : t.profile.followFailed, {
        description: describeError(error),
      });
    } finally {
      setFollowBusy(false);
    }
  };

  // Someone else's open profile: the actions are tip, follow, share, Solana Pay and the menu.
  const visitorRow = !isOwn && !profile.closed && !blocked;

  const avatar = (
    <Avatar
      author={profile}
      size={96}
      ring={storyCount === 0 ? "none" : hasUnseen ? "new" : "seen"}
    />
  );

  return (
    <div>
      <header className="relative flex flex-col gap-5 sm:flex-row sm:items-start sm:gap-7">
        {isOwn ? (
          // The way to Settings from one's own profile, where a photo app keeps its menu.
          <Link
            href="/settings"
            aria-label={t.common.settings}
            title={t.common.settings}
            className="pressable absolute top-0 right-0 flex size-11 items-center justify-center rounded-full text-muted hover:bg-white/6 hover:text-ink"
          >
            <Menu className="size-6" aria-hidden />
          </Link>
        ) : null}
        {storyCount > 0 ? (
          <button
            type="button"
            onClick={() => setStoriesOpen(true)}
            aria-label={t.profile.openStories(handleOf(profile))}
            className="pressable shrink-0 self-start rounded-full"
          >
            {avatar}
          </button>
        ) : (
          <span className="shrink-0 self-start">{avatar}</span>
        )}

        <div className={isOwn ? "min-w-0 flex-1 sm:pr-14" : "min-w-0 flex-1"}>
          <h1 className="display text-[34px] wrap-anywhere sm:text-[52px]">{nameOf(profile)}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            {/* Without a display name the heading already is the @username. */}
            {profile.username && profile.displayName && !streamer ? (
              <span className="text-[15px] font-medium text-muted">
                <Sensitive kind="handle" wallet={profile.wallet}>
                  @{profile.username}
                </Sensitive>
              </span>
            ) : null}
            <AddressPill value={profile.wallet} />
          </div>

          {/* Money and followers, then the two reputation figures; each explains itself. */}
          <ProfileMetrics profile={profile} />

          {profile.closed ? (
            <div className="mt-5 max-w-xl rounded-xl border border-line bg-section p-4">
              <p className="text-[15px] font-medium">{t.profile.closedTitle}</p>
              <p className="mt-1 text-[14px] leading-relaxed text-muted">
                {t.profile.closedBody(handleOf(profile))}
              </p>
            </div>
          ) : null}

          {/* Streamer mode: a bio and links say who someone is, so neither is shown. */}
          {streamer && (profile.bio || profile.links.length > 0) ? (
            <div className="mt-4">
              <HiddenWhileStreaming />
            </div>
          ) : null}

          {profile.bio && !streamer ? (
            <p className="mt-4 max-w-xl text-[16px] leading-relaxed wrap-anywhere whitespace-pre-line text-ink/85">
              {profile.bio}
            </p>
          ) : null}

          {profile.links.length > 0 && !streamer ? (
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
              {/* The server only stores web links; the check here is a second lock on the door. */}
              {profile.links.filter((link) => /^https?:\/\//i.test(link)).map((link) => (
                // One line per link at most: the host comes first, so cutting the tail keeps
                // what identifies it. The full address is in the tooltip and behind the click.
                <li key={link} className="max-w-full min-w-0">
                  <a
                    href={link}
                    title={link}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="flex max-w-full items-center gap-1.5 rounded-sm text-[14px] font-medium text-purple-soft"
                  >
                    <Link2 className="size-3.5 shrink-0" aria-hidden />
                    <span className="truncate underline decoration-purple-soft/40 underline-offset-4 hover:decoration-purple-soft">
                      {link.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          ) : null}

          {/* Wide screens: one line. Phones, on someone else's profile: the tip and follow pair
              fills the first line, and sharing, Solana Pay and the menu follow as a quiet second
              line, instead of whatever happened to wrap. On one's own profile the row fits as is. */}
          <div className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <div className={clsx("flex gap-2 empty:hidden", visitorRow ? "max-sm:w-full max-sm:*:flex-1" : "max-sm:*:px-5")}>
            {isOwn && profile.closed ? (
              // A closed account writes nothing off-chain until it is reopened.
              <Link href="/settings/data#close" className={buttonClasses({ variant: "secondary" })}>
                {t.closeAccount.reopen}
              </Link>
            ) : isOwn ? (
              <>
                <Button
                  variant="secondary"
                  icon={<Plus className="size-4" aria-hidden />}
                  onClick={() => setComposing(true)}
                >
                  {t.profile.addStory}
                </Button>
                <Button
                  variant="secondary"
                  icon={<Pencil className="size-4" aria-hidden />}
                  onClick={() => setEditOpen(true)}
                >
                  {t.profile.edit}
                </Button>
              </>
            ) : profile.closed || blocked ? null : (
              <>
                <Button icon={<HandCoins className="size-4" aria-hidden />} onClick={() => setTipOpen(true)}>
                  {t.profile.sendTip}
                </Button>
                <Button
                  variant="secondary"
                  loading={followBusy}
                  icon={
                    following ? (
                      <UserCheck className="size-4" aria-hidden />
                    ) : (
                      <UserPlus className="size-4" aria-hidden />
                    )
                  }
                  aria-pressed={following}
                  onClick={() => void toggleFollow()}
                >
                  {following ? t.profile.following : t.profile.follow}
                </Button>
              </>
            )}
            </div>
            {/* Sharing and settings are text: the row has one filled action at most. */}
            <div className={clsx("flex items-center gap-2", visitorRow && "max-sm:-ml-3 max-sm:gap-0")}>
              <Button
                variant="ghost"
                aria-label={t.profile.shareAria}
                icon={<Share2 className="size-4" aria-hidden />}
                className={visitorRow ? "max-sm:!h-10 max-sm:!px-3" : "max-sm:!px-3.5"}
                onClick={() => setShareOpen(true)}
              >
                <span className={visitorRow ? undefined : "max-sm:sr-only"}>{t.common.share}</span>
              </Button>
              {visitorRow && profile.onChain && profile.username ? (
                <PayWithPhone
                  target={{ kind: "profile", username: profile.username, handle: handleOf(profile) }}
                  className="max-sm:!h-10 max-sm:!px-3"
                />
              ) : null}
              {isOwn ? null : (
                <Button
                  variant="ghost"
                  aria-label={t.blocking.more(handleOf(profile))}
                  icon={<Ellipsis className="size-4" aria-hidden />}
                  className="!px-3.5 max-sm:!h-10"
                  onClick={() => setMoreOpen(true)}
                />
              )}
            </div>
          </div>

          {blocked ? (
            <p className="mt-4 flex max-w-xl gap-2.5 text-[14px] leading-relaxed text-muted">
              <Ban className="mt-[3px] size-4 shrink-0 text-danger" aria-hidden />
              <span>{t.blocking.notice(handleOf(profile))}</span>
            </p>
          ) : null}
        </div>
      </header>

      {!isOwn && supportTotal > 0n ? (
        <p className="mt-5 flex gap-2.5 text-[14px] leading-relaxed text-muted">
          <span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-green" aria-hidden />
          <span>
            {t.profile.supported(
              handleOf(profile),
              <span className="nums font-medium text-ink">{formatUsd(supportTotal)}</span>,
            )}
          </span>
        </p>
      ) : null}

      {isOwn && !profile.onChain && !profile.closed ? (
        <section className="mt-8 rounded-2xl border border-line bg-section p-5 sm:p-7">
          <h2 className="display text-[26px]">{t.profile.claimTitle}</h2>
          <p className="mt-2 mb-5 max-w-lg text-[15px] leading-relaxed text-muted">
            {t.profile.claimBody}
          </p>
          <ClaimUsername onDone={(name) => navigate.replace(`/u/${name}`)} />
        </section>
      ) : null}

      <div className="mt-10 flex items-baseline gap-5" role="tablist" aria-label={t.profile.sections}>
        {(isOwn ? (["posts", "backing", "saved"] as const) : (["posts"] as const)).map((value) => (
          // The same two-weight tabs as the feed: the open section in the title weight.
          <TitleTab
            key={value}
            label={
              value === "posts" ? t.profile.posts : value === "backing" ? t.profile.backing : t.profile.saved
            }
            selected={tab === value}
            onSelect={() => setTab(value)}
            className="text-[22px] lg:text-[26px]"
          />
        ))}
      </div>

      <div className="mt-5">
        {tab === "posts" ? (
          posts.isLoading ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
              <Skeleton className="aspect-[10/13] sm:aspect-[4/5]" />
              <Skeleton className="aspect-[10/13] sm:aspect-[4/5]" />
              <Skeleton className="hidden aspect-[4/5] sm:block" />
            </div>
          ) : (posts.data?.length ?? 0) === 0 ? (
            <EmptyState
              title={isOwn ? t.profile.ownEmptyTitle : t.profile.emptyTitle}
              action={
                isOwn ? (
                  <Link href="/create">
                    <Button>{t.common.createPost}</Button>
                  </Link>
                ) : undefined
              }
            >
              {isOwn ? t.profile.ownEmptyBody : t.profile.emptyBody(handleOf(profile))}
            </EmptyState>
          ) : (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
              {posts.data!.map((post) => (
                <li key={post.address}>
                  <PostTile post={post} />
                </li>
              ))}
            </ul>
          )
        ) : tab === "backing" ? (
          <Backing wallet={profile.wallet} />
        ) : (
          <SavedPosts />
        )}
      </div>

      <TipSheet
        creator={profile}
        creatorOnChain={profile.onChain}
        open={tipOpen}
        onOpenChange={setTipOpen}
      />
      <ShareSheet
        open={shareOpen}
        onOpenChange={setShareOpen}
        title={t.profile.shareTitle(handleOf(profile))}
        path={`/u/${profile.username ?? profile.wallet}`}
        action={profile.onChain ? `/api/actions/tip/${profile.username}` : undefined}
        actionLabel={t.profile.blinkTip}
      />
      {isOwn ? (
        <>
          <EditProfileSheet profile={profile} open={editOpen} onOpenChange={setEditOpen} />
          <StoryEditor open={composing} onClose={() => setComposing(false)} />
        </>
      ) : null}
      <StoryViewer creators={[profile]} open={storiesOpen} onClose={() => setStoriesOpen(false)} />
      {isOwn ? null : (
        <BlockSheet person={profile} blocked={blocked} open={moreOpen} onOpenChange={setMoreOpen} />
      )}
    </div>
  );
}

/** What the wallet currently has in escrow, with one-tap refunds where they are open. */
function Backing({ wallet }: { wallet: string }) {
  const support = useSupport(wallet);
  const tx = useTx();
  const t = useT();
  const [refunding, setRefunding] = useState<string | null>(null);

  if (support.isLoading) return <Skeleton className="h-40 w-full" />;
  const rows = support.data?.contributions ?? [];
  if (rows.length === 0) {
    return (
      <EmptyState
        title={t.profile.nothingInEscrow}
        action={
          <Link href="/">
            <Button variant="secondary">{t.profile.browseFeed}</Button>
          </Link>
        }
      >
        {t.profile.backingBody}
      </EmptyState>
    );
  }

  const takeRefund = async (post: PostDto, amount: string) => {
    setRefunding(post.address);
    await tx.send(
      (signer) =>
        refund(
          signer,
          { address: toAddress(post.address), creator: toAddress(post.creator) },
          toAddress(wallet),
        ),
      {
        pending: t.profile.refundingAmount(formatUsd(amount)),
        success: t.profile.refundedAmount(formatUsd(amount)),
        invalidate: [["support"], ["post", post.address], ["supporters", post.address], ["feed"]],
      },
    );
    setRefunding(null);
  };

  return (
    <ul className="flex flex-col">
      {rows.map(({ post, amount }) => (
        <li
          key={post.address}
          className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-4 first:border-t"
        >
          <Link href={`/p/${post.address}`} className="min-w-0 flex-1 basis-56 rounded-lg">
            <span className="flex flex-wrap items-center gap-1.5">
              <KindTag kind={post.kind} />
              <StatusTag post={post} />
            </span>
            <span className="mt-2 block truncate font-medium">
              <SafeText text={post.title} />
            </span>
            <span className="block truncate text-[13px] text-muted">{handleOf(post.author)}</span>
          </Link>
          <span className="stat text-2xl">{formatUsd(amount)}</span>
          {isRefundable(post) ? (
            <Button
              size="sm"
              variant="secondary"
              loading={tx.pending && refunding === post.address}
              disabled={tx.pending && refunding !== post.address}
              onClick={() => void takeRefund(post, amount)}
            >
              {t.profile.takeRefund}
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
