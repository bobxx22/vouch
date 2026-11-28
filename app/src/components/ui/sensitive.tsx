"use client";

import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { type ComponentProps, type ReactNode } from "react";

import { aliasOf, MASK, maskIfStreamer, type Role, safePath, useSafeHref, useStreamer } from "@/lib/client/streamer";
import { useT } from "@/lib/client/i18n";

/**
 * The one primitive for anything that could tell a stream's viewers whose account this is.
 * With streamer mode off it renders what it is given; with it on, a neutral stand-in, and the
 * real value is not in the page at all (not blurred, not in an attribute, not on hover).
 *
 * - `name`, `handle`: who someone is; the stand-in is "You" or "Creator #2" (`role` picks the word);
 * - `address`: a wallet, an account or a signature;
 * - `amount`: money that could be matched to a transaction;
 * - `count`: a personal counter (followers);
 * - `text`: free text (a title, a bio, a comment), shown with addresses, @handles and amounts
 *   replaced;
 * - `hidden`: anything else that has no stand-in (links to Explorer, profile links): not shown.
 */
type Props =
  | { kind: "name" | "handle"; wallet: string; role?: Role; children: ReactNode }
  | { kind: "address" | "amount" | "count" | "hidden"; children: ReactNode }
  | { kind: "text"; text: string };

export function Sensitive(props: Props) {
  const streamer = useStreamer();
  if (props.kind === "text") return <>{streamer ? maskIfStreamer(props.text) : props.text}</>;
  if (!streamer) return <>{props.children}</>;
  switch (props.kind) {
    case "name":
    case "handle":
      return <>{aliasOf(props.wallet, props.role)}</>;
    case "amount":
      return <>${MASK}</>;
    case "address":
    case "count":
      return <>{MASK}</>;
    case "hidden":
      return null;
  }
}

/** Free text as the screen may show it: `<SafeText text={post.title} />`. */
export function SafeText({ text }: { text: string }) {
  return <Sensitive kind="text" text={text} />;
}

/** A one-line notice that something is hidden while streaming. */
export function HiddenWhileStreaming({ children }: { children?: ReactNode }) {
  const t = useT();
  return <p className="text-[13px] leading-snug text-muted">{children ?? t.streamer.hidden}</p>;
}

type LinkProps = Omit<ComponentProps<typeof NextLink>, "href"> & { href: string };

/**
 * Every link of the app goes through this one. With streamer mode on, a link to a profile or
 * a post carries its pseudonym (`/s/<token>`), so the status bar on hover and the address bar
 * after the click never show a name or an address. While the pseudonym is still being fetched
 * the link points nowhere and waits for it when clicked.
 */
export function AppLink({ href, onClick, prefetch, ...rest }: LinkProps) {
  const router = useRouter();
  const safe = useSafeHref(href);
  if (safe !== null) return <NextLink href={safe} prefetch={prefetch} onClick={onClick} {...rest} />;
  return (
    <NextLink
      href="#"
      prefetch={false}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        void safePath(href).then((path) => router.push(path));
      }}
      {...rest}
    />
  );
}

/** `router.push` for code (a tap on a card, a redirect), with the same pseudonyms as links. */
export function useAppNavigate() {
  const router = useRouter();
  return {
    push: (href: string) => void safePath(href).then((path) => router.push(path)),
    replace: (href: string) => void safePath(href).then((path) => router.replace(path)),
  };
}
