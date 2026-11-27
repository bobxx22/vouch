"use client";

import { address as toAddress } from "@solana/kit";
import { useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import {
  HandCoins,
  Link2,
  Pencil,
  Plus,
  Settings,
  Share2,
  UserCheck,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useUi } from "@/app/providers";
import { KindTag, StatusTag } from "@/components/post/post-bits";
import { PostTile } from "@/components/post/post-tile";
import { StoryComposer } from "@/components/stories/story-composer";
import { StoryViewer } from "@/components/stories/story-viewer";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { AddressPill, EmptyState, Skeleton } from "@/components/ui/misc";
import { api, ApiClientError } from "@/lib/client/api";
import { describeError } from "@/lib/client/errors";
import { formatCount, formatUsd, handleOf, nameOf } from "@/lib/client/format";
import { useEnsureSession, useSession, useTx, useWallet } from "@/lib/client/hooks";
import { isRefundable, useFeed, useSupport } from "@/lib/client/posts";
import { useProfile } from "@/lib/client/profiles";
import { useStories } from "@/lib/client/stories";
import type { PostDto, ProfileDto } from "@/lib/shared/types";
import { refund } from "@/lib/solana/actions";

import { ClaimUsername } from "./claim-username";
import { EditProfileSheet } from "./edit-profile-sheet";
import { ShareSheet } from "./share-sheet";
import { TipSheet } from "./tip-sheet";

export function ProfileView() {
  const params = useParams<{ handle: string }>();
  const handle = decodeURIComponent(params.handle);
  const router = useRouter();
  const { address: wallet, ready } = useWallet();
  const { openWallet, openSettings } = useUi();

  // "/u/me" is a shortcut to the connected wallet's profile.
  const isMe = handle === "me";
  const query = useProfile(isMe ? wallet : handle);
  const username = query.data?.profile.username;

  useEffect(() => {
    if (isMe && username) router.replace(`/u/${username}`);
  }, [isMe, username, router]);

  if (isMe && !wallet) {
    if (!ready) return <ProfileSkeleton />;
    return (
      <EmptyState
        title="Connect a wallet to see your profile."
        action={
          <div className="flex flex-wrap gap-2">
            <Button onClick={openWallet}>Connect wallet</Button>
            {/* Phones have no rail, so this page is where Settings lives for them. */}
            <Button
              variant="secondary"
              className="lg:hidden"
              icon={<Settings className="size-4" aria-hidden />}
              onClick={openSettings}
            >
              Settings
            </Button>
          </div>
        }
      >
        Your profile shows what you raised, the promises you kept and the stories you share with
        supporters.
      </EmptyState>
    );
  }
  if (query.isLoading) return <ProfileSkeleton />;
  if (query.error || !query.data) {
    const missing = query.error instanceof ApiClientError && query.error.status === 404;
    return (
      <EmptyState
        title={missing ? "Nobody has claimed this name." : "The profile could not be loaded."}
        action={
          <Link href="/">
            <Button variant="secondary">Back to the feed</Button>
          </Link>
        }
      >
        {missing
          ? "Check the spelling, or open a profile by its wallet address."
          : "The network did not answer. Reload the page to try again."}
      </EmptyState>
    );
  }

  return <Profile profile={query.data.profile} following={query.data.following} />;
}

function ProfileSkeleton() {
  return (
    <div>
      <div className="flex items-center gap-5">
        <Skeleton className="size-24" />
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

function Profile({ profile, following }: { profile: ProfileDto; following: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { address: wallet } = useWallet();
  const { openSettings } = useUi();
  const session = useSession();
  const ensureSession = useEnsureSession();

  const isOwn = wallet === profile.wallet;
  const posts = useFeed({ creator: profile.wallet });
  const stories = useStories(profile.wallet, session.wallet);
  const mySupport = useSupport(!isOwn ? wallet : undefined, profile.wallet);
  const supportTotal = BigInt(mySupport.data?.supportTotal ?? "0");

  const [tab, setTab] = useState<"posts" | "backing">("posts");
  const [tipOpen, setTipOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [storiesOpen, setStoriesOpen] = useState(false);
  const [composing, setComposing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  const storyCount = stories.data?.length ?? 0;
  const hasUnseen = Boolean(stories.data?.some((story) => !story.seen));
  const judged = profile.promisesKept + profile.promisesBroken;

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
      toast.error(following ? "Could not unfollow" : "Could not follow", {
        description: describeError(error),
      });
    } finally {
      setFollowBusy(false);
    }
  };

  const avatar = (
    <Avatar
      author={profile}
      size={96}
      ring={storyCount === 0 ? "none" : hasUnseen ? "new" : "seen"}
    />
  );

  return (
    <div>
      <header className="flex flex-col gap-5 sm:flex-row sm:items-start sm:gap-7">
        {storyCount > 0 ? (
          <button
            type="button"
            onClick={() => setStoriesOpen(true)}
            aria-label={`Open ${handleOf(profile)}'s stories`}
            className="pressable shrink-0 self-start outline-none"
          >
            {avatar}
          </button>
        ) : (
          <span className="shrink-0 self-start">{avatar}</span>
        )}

        <div className="min-w-0 flex-1">
          <h1 className="display text-[34px] wrap-anywhere sm:text-5xl">{nameOf(profile)}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            {/* Without a display name the heading already is the @username. */}
            {profile.username && profile.displayName ? (
              <span className="text-[15px] font-semibold text-muted">@{profile.username}</span>
            ) : null}
            <AddressPill value={profile.wallet} />
          </div>

          {profile.bio ? (
            <p className="mt-4 max-w-xl text-[16px] leading-relaxed wrap-anywhere whitespace-pre-line text-ink/90">
              {profile.bio}
            </p>
          ) : null}

          {profile.links.length > 0 ? (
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
                    className="flex max-w-full items-center gap-1.5 text-[14px] font-medium text-purple-soft outline-none"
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

          <div className="mt-5 flex flex-wrap gap-2">
            {isOwn ? (
              <>
                <Button
                  variant="light"
                  icon={<Plus className="size-4" aria-hidden />}
                  onClick={() => setComposing(true)}
                >
                  Add story
                </Button>
                <Button
                  variant="secondary"
                  icon={<Pencil className="size-4" aria-hidden />}
                  onClick={() => setEditOpen(true)}
                >
                  Edit profile
                </Button>
              </>
            ) : (
              <>
                <Button icon={<HandCoins className="size-4" aria-hidden />} onClick={() => setTipOpen(true)}>
                  Send a tip
                </Button>
                <Button
                  variant={following ? "secondary" : "light"}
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
                  {following ? "Following" : "Follow"}
                </Button>
              </>
            )}
            <Button
              variant="secondary"
              aria-label="Share this profile"
              icon={<Share2 className="size-4" aria-hidden />}
              onClick={() => setShareOpen(true)}
            >
              Share
            </Button>
            {isOwn ? (
              // On wide screens Settings is in the left rail; phones reach it from here.
              <Button
                variant="secondary"
                className="lg:hidden"
                aria-label="Settings"
                icon={<Settings className="size-4" aria-hidden />}
                onClick={openSettings}
              />
            ) : null}
          </div>
        </div>
      </header>

      {/* Reputation, read from the on-chain profile */}
      <dl className="mt-8 grid grid-cols-2 gap-px bg-line sm:grid-cols-4">
        <Figure
          value={formatUsd(profile.totalReceived, { compact: true })}
          label="received on-chain"
          accent={storyCount === 0}
        />
        <Figure
          value={formatCount(profile.followers)}
          label={profile.followers === 1 ? "follower" : "followers"}
        />
        <Figure
          value={judged === 0 ? "0" : `${profile.promisesKept}/${judged}`}
          label={
            profile.promisesBroken > 0
              ? `promises kept, ${profile.promisesBroken} broken`
              : "promises kept"
          }
        />
        <Figure
          value={formatCount(profile.asksFunded + profile.auctionsHeld)}
          label={`asks funded and auctions held`}
        />
      </dl>

      {!isOwn && supportTotal > 0n ? (
        <p className="mt-4 border-l-2 border-green pl-4 text-[14px] leading-relaxed text-muted">
          You have supported {handleOf(profile)} with{" "}
          <span className="nums font-semibold text-ink">{formatUsd(supportTotal)}</span> in total.
          That opens their supporter-only stories up to that amount.
        </p>
      ) : null}

      {isOwn && !profile.onChain ? (
        <section className="mt-8 border border-line bg-section p-5 sm:p-6">
          <h2 className="display text-2xl">Claim your username</h2>
          <p className="mt-2 mb-5 max-w-lg text-[15px] leading-relaxed text-muted">
            Posts, tips and supporter-only stories all hang off your on-chain profile. Pick a
            name: it is reserved by the program, so nobody else can take it.
          </p>
          <ClaimUsername onDone={(name) => router.replace(`/u/${name}`)} />
        </section>
      ) : null}

      <div className="mt-10 flex gap-6" role="tablist" aria-label="Profile sections">
        {(isOwn ? (["posts", "backing"] as const) : (["posts"] as const)).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={clsx(
              "display border-b-2 pb-1.5 text-2xl outline-none",
              tab === value
                ? "border-white text-ink"
                : "border-transparent text-faint hover:text-muted focus-visible:text-ink",
            )}
          >
            {value === "posts" ? "Posts" : "Backing"}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {tab === "posts" ? (
          posts.isLoading ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Skeleton className="aspect-[4/5]" />
              <Skeleton className="aspect-[4/5]" />
              <Skeleton className="hidden aspect-[4/5] sm:block" />
            </div>
          ) : (posts.data?.length ?? 0) === 0 ? (
            <EmptyState
              title={isOwn ? "You have not posted yet." : "No posts yet."}
              action={
                isOwn ? (
                  <Link href="/create">
                    <Button>Create a post</Button>
                  </Link>
                ) : undefined
              }
            >
              {isOwn
                ? "Ask for help, put a bond behind a promise, or let people vote with a wheel."
                : `${handleOf(profile)} has not asked for anything yet. You can still send a tip.`}
            </EmptyState>
          ) : (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {posts.data!.map((post) => (
                <li key={post.address}>
                  <PostTile post={post} />
                </li>
              ))}
            </ul>
          )
        ) : (
          <Backing wallet={profile.wallet} />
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
        title={`Share ${handleOf(profile)}`}
        path={`/u/${profile.username ?? profile.wallet}`}
        action={profile.onChain ? `/api/actions/tip/${profile.username}` : undefined}
        actionLabel="tip"
      />
      {isOwn ? (
        <>
          <EditProfileSheet profile={profile} open={editOpen} onOpenChange={setEditOpen} />
          <StoryComposer open={composing} onOpenChange={setComposing} />
        </>
      ) : null}
      <StoryViewer creators={[profile]} open={storiesOpen} onClose={() => setStoriesOpen(false)} />
    </div>
  );
}

function Figure({ value, label, accent = false }: { value: string; label: string; accent?: boolean }) {
  return (
    <div className="bg-bg px-1 py-4 sm:px-4 sm:first:pl-0">
      <dd className={clsx("stat truncate text-[34px]", accent && "text-gradient")}>{value}</dd>
      <dt className="mt-1.5 text-[12px] leading-snug text-muted">{label}</dt>
    </div>
  );
}

/** What the wallet currently has in escrow, with one-tap refunds where they are open. */
function Backing({ wallet }: { wallet: string }) {
  const support = useSupport(wallet);
  const tx = useTx();
  const [refunding, setRefunding] = useState<string | null>(null);

  if (support.isLoading) return <Skeleton className="h-40 w-full" />;
  const rows = support.data?.contributions ?? [];
  if (rows.length === 0) {
    return (
      <EmptyState
        title="Nothing in escrow."
        action={
          <Link href="/">
            <Button variant="secondary">Browse the feed</Button>
          </Link>
        }
      >
        Posts you back show up here with what you put in. If one fails or is cancelled, this is
        where you take your money back.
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
        pending: `Refunding ${formatUsd(amount)}…`,
        success: `${formatUsd(amount)} is back in your wallet`,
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
          <Link href={`/p/${post.address}`} className="min-w-0 flex-1 basis-56 outline-none">
            <span className="flex flex-wrap items-center gap-1.5">
              <KindTag kind={post.kind} />
              <StatusTag post={post} />
            </span>
            <span className="mt-2 block truncate font-semibold">{post.title}</span>
            <span className="block truncate text-[13px] text-muted">{handleOf(post.author)}</span>
          </Link>
          <span className="stat text-2xl">{formatUsd(amount)}</span>
          {isRefundable(post) ? (
            <Button
              size="sm"
              loading={tx.pending && refunding === post.address}
              disabled={tx.pending && refunding !== post.address}
              onClick={() => void takeRefund(post, amount)}
            >
              Take refund
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
