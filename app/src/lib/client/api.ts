import type {
  ActivityDto,
  AuthorDto,
  CommentDto,
  FeedPageDto,
  MoneyEntryDto,
  PersonDto,
  PostDto,
  ProfileDto,
  StoryDto,
  StoryTrayItem,
  SupporterDto,
} from "@/lib/shared/types";
import type { StoryOverlay } from "@/lib/shared/story-overlay";
import type { ReportReason } from "@/lib/shared/curation";
import type { LiveEventDto, SuggestionDto } from "@/lib/shared/discover";
import type { OnboardingDto } from "@/lib/shared/onboarding";
import type { NotificationDto, NotificationKind } from "@/lib/shared/notifications";
import type { DeletionSummary } from "@/lib/shared/user-data";

import type { FixtureMode } from "./fixtures";
import { getT } from "./i18n";

/**
 * Typed wrappers around the app's own API routes.
 */

export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const FIXTURE_KEY = "vouch.fixture";

/** Development only: which stress fixture (if any) stands in for the API. */
export function fixtureMode(): FixtureMode | null {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return null;
  try {
    const value = window.sessionStorage.getItem(FIXTURE_KEY);
    return value === "worst" || value === "empty" || value === "one" ? value : null;
  } catch {
    return null;
  }
}

export function setFixtureMode(mode: FixtureMode | null): void {
  try {
    if (mode) window.sessionStorage.setItem(FIXTURE_KEY, mode);
    else window.sessionStorage.removeItem(FIXTURE_KEY);
  } catch {
    // Without session storage the switch simply does nothing.
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // Development builds can answer reads from stress fixtures instead of the server. The
  // check is on a build-time constant, so production bundles carry neither the branch nor
  // the fixture file.
  if (process.env.NODE_ENV !== "production" && (!init?.method || init.method === "GET")) {
    const mode = fixtureMode();
    if (mode) {
      const { resolveFixture } = await import("./fixtures");
      const fixture = resolveFixture(mode, path);
      if (fixture) {
        if (fixture.status && fixture.status >= 400) {
          throw new ApiClientError(fixture.status, (fixture.body as { error: string }).error);
        }
        return fixture.body as T;
      }
    }
  }
  const response = await fetch(path, {
    ...init,
    headers: init?.body ? { "content-type": "application/json", ...init.headers } : init?.headers,
    credentials: "same-origin",
  });
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    data = undefined;
  }
  if (!response.ok) {
    const message = (data as { error?: string } | undefined)?.error ?? getT().errors.noAnswer;
    throw new ApiClientError(response.status, message);
  }
  return data as T;
}

const get = <T>(path: string) => request<T>(path);
const send = <T>(method: string, path: string, body?: unknown) =>
  request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

// -- session -----------------------------------------------------------------

export type Challenge = { domain: string; uri: string; nonce: string; issuedAt: string };

export const api = {
  challenge: () => get<Challenge>("/api/auth/challenge"),
  verify: (address: string, signature: string) =>
    send<{ wallet: string }>("POST", "/api/auth/verify", { address, signature }),
  session: () => get<{ wallet: string | null }>("/api/auth/session"),
  signOut: () => send<{ wallet: null }>("DELETE", "/api/auth/session"),

  me: () =>
    get<{
      wallet: string | null;
      profile?: ProfileDto;
      following?: string[];
      closed?: boolean;
      moderator?: boolean;
      storiesPosted?: number;
    }>("/api/me"),
  live: () => get<{ events: LiveEventDto[] }>("/api/live"),
  onboarding: (wallet: string) =>
    get<OnboardingDto>(`/api/onboarding?${new URLSearchParams({ wallet })}`),
  suggestedPeople: () => get<{ people: SuggestionDto[] }>("/api/people/suggested"),
  saveProfile: (edit: {
    displayName?: string | null;
    bio?: string | null;
    avatarKey?: string | null;
    links?: string[];
  }) => send<{ profile: ProfileDto }>("PUT", "/api/me", edit),

  // -- posts -----------------------------------------------------------------

  feed: (params: {
    tab?: string;
    kind?: string;
    sort?: string;
    creator?: string;
    q?: string;
    cursor?: string | null;
    limit?: number;
  }) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
    }
    return get<FeedPageDto>(`/api/feed?${query}`);
  },
  post: (address: string, viewer?: string) =>
    get<{
      post: PostDto;
      liked: boolean;
      contribution: { amount: string; approved: boolean } | null;
    }>(`/api/posts/${address}${viewer ? `?viewer=${viewer}` : ""}`),
  history: (address: string, account: "post" | "auction" = "post") =>
    get<{
      account: string;
      transactions: { signature: string; blockTime: number | null; failed: boolean }[];
    }>(`/api/posts/${address}/history?account=${account}`),
  config: () =>
    get<{
      config: {
        admin: string;
        arbiter: string;
        mint: string;
        paused: boolean;
        faucetAmount: string;
        faucetCooldownSecs: number;
      } | null;
    }>("/api/config"),
  supporters: (address: string) =>
    get<{ supporters: SupporterDto[] }>(`/api/posts/${address}/supporters`),
  comments: (address: string) => get<{ comments: CommentDto[] }>(`/api/posts/${address}/comments`),
  addComment: (address: string, body: string) =>
    send<{ comment: CommentDto }>("POST", `/api/posts/${address}/comments`, { body }),
  deleteComment: (address: string, id: string) =>
    send<{ ok: true }>("DELETE", `/api/posts/${address}/comments?${new URLSearchParams({ id })}`),
  like: (address: string, liked: boolean) =>
    send<{ liked: boolean; likes: number }>("POST", `/api/posts/${address}/like`, { liked }),
  save: (address: string, saved: boolean) =>
    send<{ saved: boolean }>("POST", `/api/posts/${address}/save`, { saved }),
  hide: (address: string, hidden: boolean) =>
    send<{ hidden: boolean }>("POST", `/api/posts/${address}/hide`, { hidden }),
  mute: (creator: string, muted: boolean) =>
    send<{ muted: boolean }>("POST", "/api/mutes", { creator, muted }),
  report: (address: string, reason: ReportReason, note?: string) =>
    send<{ reported: true }>("POST", `/api/posts/${address}/report`, { reason, note }),
  saved: () => get<{ posts: PostDto[] }>("/api/me/saved"),
  reports: () =>
    get<{
      reports: {
        id: string;
        post: string;
        postTitle: string | null;
        reason: ReportReason;
        note: string | null;
        createdAt: string;
        reporter: AuthorDto;
        creator: AuthorDto;
      }[];
    }>("/api/reports"),
  saveContent: (content: {
    description: string;
    media: { key: string; kind: "image" | "video"; width?: number; height?: number }[];
  }) => send<{ contentHash: string }>("POST", "/api/content", content),

  // -- profiles --------------------------------------------------------------

  profile: (handle: string) =>
    get<{ profile: ProfileDto; following: boolean; blocked?: boolean }>(
      `/api/profiles/${encodeURIComponent(handle)}`,
    ),
  block: (wallet: string, block: boolean) =>
    send<{ blocked: boolean }>("POST", "/api/blocks", { wallet, block }),
  myBlocks: () => get<{ blocked: (AuthorDto & { since: string })[] }>("/api/me/blocks"),
  searchPeople: (q: string) =>
    get<{ people: PersonDto[] }>(`/api/search/people?${new URLSearchParams({ q })}`),
  follow: (wallet: string, follow: boolean) =>
    send<{ following: boolean }>("POST", "/api/follow", { wallet, follow }),
  support: (wallet: string, creator?: string) =>
    get<{
      supportTotal: string | null;
      contributions: { post: PostDto; amount: string; approved: boolean }[];
    }>(`/api/wallets/${wallet}/support${creator ? `?creator=${creator}` : ""}`),

  // -- stories ---------------------------------------------------------------

  storyTray: () => get<{ tray: StoryTrayItem[] }>("/api/stories"),
  stories: (creator: string) => get<{ stories: StoryDto[] }>(`/api/stories?creator=${creator}`),
  createStory: (story: {
    kind: "image" | "video" | "text";
    mediaKey?: string;
    preview?: string;
    body?: string;
    background?: string;
    access: string;
    minSupport?: string;
    post?: string;
    overlay?: StoryOverlay;
  }) => send<{ id: string }>("POST", "/api/stories", story),
  markStorySeen: (id: string) => send<{ ok: true }>("POST", `/api/stories/${id}`),
  deleteStory: (id: string) => send<{ ok: true }>("DELETE", `/api/stories/${id}`),

  // -- promises --------------------------------------------------------------

  proof: (post: string) =>
    get<{
      proof: {
        note: string | null;
        sha256: string;
        url: string | null;
        contentType: string | null;
        createdAt: string;
      } | null;
    }>(`/api/proofs/${post}`),
  saveProof: (post: string, proof: { mediaKey?: string; note?: string; sha256: string }) =>
    send<{ ok: true }>("POST", `/api/proofs/${post}`, proof),
  disputeNotes: (post: string) =>
    get<{
      notes: { reason: string; reasonHash: string; createdAt: string; author: SupporterDto["author"] }[];
    }>(`/api/disputes/${post}`),
  saveDisputeNote: (post: string, reason: string) =>
    send<{ reasonHash: string }>("POST", `/api/disputes/${post}`, { reason }),

  // -- own data --------------------------------------------------------------

  deleteMyData: (confirm: string) =>
    send<{ deleted: DeletionSummary }>("DELETE", "/api/me/data", { confirm }),
  closeAccount: (confirm: string) =>
    send<{ closed: true; deleted: DeletionSummary }>("DELETE", "/api/me/account", { confirm }),
  reopenAccount: () => send<{ closed: false }>("POST", "/api/me/account"),
  activity: () => get<{ activity: ActivityDto }>("/api/me/activity"),

  // -- notifications ---------------------------------------------------------

  notifications: (before?: string | null) =>
    get<{ items: NotificationDto[]; unread: number; nextBefore: string | null }>(
      `/api/notifications${before ? `?${new URLSearchParams({ before })}` : ""}`,
    ),
  unreadCount: () => get<{ unread: number }>("/api/notifications/count"),
  markRead: (target: { all: true } | { ids: string[] }) =>
    send<{ unread: number }>("POST", "/api/notifications/read", target),
  notificationSettings: () => get<{ muted: NotificationKind[] }>("/api/notifications/settings"),
  saveNotificationSettings: (muted: NotificationKind[]) =>
    send<{ muted: NotificationKind[] }>("PUT", "/api/notifications/settings", { muted }),
  /** "This transaction confirmed": the server reads it from the chain and notifies whom it concerns. */
  reportTx: (signature: string) => send<{ notified: number }>("POST", "/api/notifications/tx", { signature }),
  moneyHistory: () => get<{ entries: MoneyEntryDto[] }>("/api/me/history"),

  // -- faucet and uploads ----------------------------------------------------

  faucet: (address: string) =>
    send<{ signature: string; usdc: string; sol: string; usdcWaitSecs: number }>(
      "POST",
      "/api/faucet",
      { address },
    ),
  uploadUrl: (file: { contentType: string; size: number; visibility: "public" | "private" }) =>
    send<{
      key: string;
      url: string | null;
      upload: { url: string; headers: Record<string, string> };
    }>("POST", "/api/media/upload-url", file),
};

/**
 * Fetches the signed-in wallet's off-chain data as the file the server prepared, and hands it
 * to the browser's download manager.
 */
export async function downloadMyData(): Promise<void> {
  const response = await fetch("/api/me/data", { credentials: "same-origin" });
  if (!response.ok) {
    let message = getT().errors.noAnswer;
    try {
      message = ((await response.json()) as { error?: string }).error ?? message;
    } catch {
      // Not JSON: keep the generic message.
    }
    throw new ApiClientError(response.status, message);
  }
  const name =
    /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ??
    "vouch-data.json";
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // The download has its own reference by now; release ours once it had time to start.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Uploads a file and returns its storage key (and URL, for public files). */
export async function uploadFile(
  file: Blob,
  visibility: "public" | "private",
): Promise<{ key: string; url: string | null }> {
  const target = await api.uploadUrl({
    contentType: file.type,
    size: file.size,
    visibility,
  });
  const response = await fetch(target.upload.url, {
    method: "PUT",
    headers: target.upload.headers,
    body: file,
  });
  if (!response.ok) throw new ApiClientError(response.status, getT().errors.uploadFailed);
  return { key: target.key, url: target.url };
}
