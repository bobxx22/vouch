"use client";

/* eslint-disable @next/next/no-img-element */
import { clsx } from "clsx";
import { useState } from "react";

import { useStreamer } from "@/lib/client/streamer";
import type { AuthorDto } from "@/lib/shared/types";

type AvatarProps = {
  author: Pick<AuthorDto, "wallet" | "username" | "displayName" | "avatarUrl">;
  /** Edge length in pixels. */
  size?: number;
  /**
   * Story ring around the avatar: "new" draws the brand gradient, "seen" a quiet outline.
   */
  ring?: "none" | "new" | "seen";
  className?: string;
};

function initialOf(author: AvatarProps["author"]): string {
  const source = author.displayName || author.username || author.wallet;
  // By code point, so that a name starting with an emoji or a rare character stays whole.
  return (Array.from(source.trim())[0] ?? "?").toUpperCase();
}

/**
 * A round avatar. A story ring is a slightly larger circle behind the picture: the brand
 * gradient while there is something new, a hairline once everything has been seen.
 */
export function Avatar({ author, size = 40, ring = "none", className }: AvatarProps) {
  // A picture that fails to load falls back to the initial instead of a broken-image icon.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  // Streamer mode: a neutral disc instead of a face or the first letter of a name.
  const streamer = useStreamer();
  const pictureUrl =
    !streamer && author.avatarUrl && author.avatarUrl !== failedUrl ? author.avatarUrl : null;
  const ringWidth = ring === "none" ? 0 : Math.max(2, Math.round(size * 0.04));
  const gap = ring === "none" ? 0 : Math.max(2, Math.round(size * 0.05));
  const outer = size + (ringWidth + gap) * 2;

  const picture = (
    <span
      className="relative block shrink-0 overflow-hidden rounded-full bg-elev-2"
      style={{ width: size, height: size }}
    >
      {streamer ? (
        <span
          className="block size-full bg-[radial-gradient(120%_120%_at_30%_20%,#3a3a48_0%,#1b1b22_70%)]"
          aria-hidden
        />
      ) : pictureUrl ? (
        <img
          src={pictureUrl}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          onError={() => setFailedUrl(pictureUrl)}
          className="size-full object-cover"
        />
      ) : (
        <span
          className="flex size-full items-center justify-center font-medium text-ink"
          style={{ fontSize: Math.round(size * 0.4) }}
          aria-hidden
        >
          {initialOf(author)}
        </span>
      )}
    </span>
  );

  if (ring === "none") {
    return <span className={clsx("inline-block shrink-0", className)}>{picture}</span>;
  }

  return (
    <span
      className={clsx("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: outer, height: outer }}
    >
      <span
        className={clsx(
          "absolute inset-0 rounded-full",
          ring === "new"
            ? "bg-[linear-gradient(135deg,var(--color-purple),var(--color-green))]"
            : "bg-line-strong",
        )}
        aria-hidden
      />
      <span className="absolute rounded-full bg-bg" style={{ inset: ringWidth }} aria-hidden />
      <span className="relative">{picture}</span>
    </span>
  );
}
