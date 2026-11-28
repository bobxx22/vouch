/**
 * "Download my data" and "Delete my data": the shapes and the confirmation rule shared by the
 * server routes and the settings panel.
 */

/**
 * What a person types before their off-chain data is deleted: their own @username, or the
 * word "delete" for a wallet that never claimed one.
 */
export function deletionPhrase(username: string | null | undefined): string {
  return username ? `@${username}` : "delete";
}

/** Checked in the browser to enable the button, and again on the server before deleting. */
export function confirmsDeletion(typed: string, username: string | null | undefined): boolean {
  const value = typed.trim().toLowerCase();
  if (!username) return value === "delete";
  return value.replace(/^@/, "") === username.toLowerCase();
}

/** How many records of each kind a deletion removed. */
export type DeletionSummary = {
  profile: boolean;
  comments: number;
  likes: number;
  following: number;
  stories: number;
  storyViews: number;
  files: number;
  /** Accounts this wallet had blocked. */
  blocks: number;
};

/** The file a person downloads: every row the database holds under their wallet. */
export type UserDataExport = {
  format: "vouch-user-data";
  version: 1;
  exportedAt: string;
  wallet: string;
  /** What this file covers, in plain words. */
  about: string[];
  onChain: {
    note: string;
    explorer: string;
  };
  profile: {
    username: string | null;
    displayName: string | null;
    bio: string | null;
    avatarKey: string | null;
    links: string[];
    createdAt: string;
    updatedAt: string;
  } | null;
  following: { wallet: string; since: string }[];
  followers: { wallet: string; since: string }[];
  likes: { post: string; at: string }[];
  comments: { id: string; post: string; body: string; at: string }[];
  stories: {
    id: string;
    kind: string;
    access: string;
    minSupport: string;
    post: string | null;
    body: string | null;
    background: string | null;
    mediaKey: string | null;
    preview: string | null;
    /** Stickers and, for a video, its framing and every layer (see story-overlay.ts). */
    overlay: unknown;
    createdAt: string;
    expiresAt: string;
  }[];
  storyViews: { story: string; at: string }[];
  /** Accounts this wallet blocked. */
  blocks: { wallet: string; since: string }[];
  /** Notifications this wallet received. */
  notifications: {
    kind: string;
    actor: string | null;
    post: string | null;
    amount: string | null;
    detail: unknown;
    at: string;
    readAt: string | null;
  }[];
  /** Kinds of notification this wallet switched off. */
  mutedNotifications: string[];
  /** Posts this wallet saved, hid, and creators it muted (the "…" menu of a post). */
  savedPosts: { post: string; at: string }[];
  hiddenPosts: { post: string; at: string }[];
  mutedCreators: { wallet: string; at: string }[];
  /** Reports this wallet filed. They stay with the moderator after a deletion. */
  reports: { post: string; reason: string; note: string | null; at: string }[];
  files: {
    key: string;
    contentType: string;
    sizeBytes: number;
    visibility: "public" | "private";
    uploadedAt: string;
    /** Public files have a lasting address; private ones get a link that expires. */
    url: string | null;
    urlExpiresAt: string | null;
  }[];
  posts: { contentHash: string; content: unknown; savedAt: string }[];
  proofs: {
    post: string;
    note: string | null;
    mediaKey: string | null;
    sha256: string;
    savedAt: string;
  }[];
  disputeNotes: { post: string; reason: string; reasonHash: string; savedAt: string }[];
  faucetGrants: { lamports: string; networkKey: string; at: string }[];
};
