import type { AuthorDto } from "./types";

/**
 * Notifications: their kinds and the shape the browser receives. No server or browser imports.
 */

/** Every kind, in the order Settings lists their switches. */
export const NOTIFICATION_KINDS = [
  "contribution",
  "tip",
  "comment",
  "follower",
  "promise",
  "wheel",
  "story",
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export function isNotificationKind(value: unknown): value is NotificationKind {
  return typeof value === "string" && (NOTIFICATION_KINDS as readonly string[]).includes(value);
}

/** What happened in a promise or on a wheel; stored in `detail.event`. */
export type NotificationEvent =
  | "proofSubmitted"
  | "proofApproved"
  | "promiseDisputed"
  | "ruledKept"
  | "ruledBroken"
  | "spinning"
  | "settled";

export type NotificationDto = {
  id: string;
  kind: NotificationKind;
  /** Who did it; `null` when nobody in particular did (a wheel that stopped). */
  actor: AuthorDto | null;
  post: string | null;
  postTitle: string | null;
  /** Base units, for money. */
  amount: string | null;
  event: NotificationEvent | null;
  /** A comment's first words, or the winning option of a wheel. */
  text: string | null;
  /** For stories: whether it is gated (supporters, followers, backers). */
  gated: boolean;
  createdAt: string;
  read: boolean;
};

/** How often the badge asks the server for the unread count. */
export const UNREAD_POLL_MS = 30_000;
