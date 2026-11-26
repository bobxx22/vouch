"use client";

/* eslint-disable @next/next/no-img-element */
import { clsx } from "clsx";
import { type CSSProperties, useState } from "react";

import type { AuthorDto } from "@/lib/shared/types";

type AvatarProps = {
  author: Pick<AuthorDto, "wallet" | "username" | "displayName" | "avatarUrl">;
  /** Edge length in pixels. */
  size?: number;
  /**
   * Story ring around the avatar: "new" draws the brand gradient, "seen" a quiet outline,
   * "locked" the gradient with a gap pattern to hint at supporter-only content.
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
 * Avatars are parallelograms: the same slant as every other shape in the app, instead of the
 * usual circle. A story ring is a slightly larger parallelogram behind the picture.
 */
export function Avatar({ author, size = 40, ring = "none", className }: AvatarProps) {
  // A picture that fails to load falls back to the initial instead of a broken-image icon.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const pictureUrl = author.avatarUrl && author.avatarUrl !== failedUrl ? author.avatarUrl : null;
  const ringWidth = ring === "none" ? 0 : Math.max(2, Math.round(size * 0.055));
  const gap = ring === "none" ? 0 : Math.max(2, Math.round(size * 0.045));
  const outer = size + (ringWidth + gap) * 2;

  const picture = (
    <span
      className="slant relative block shrink-0 overflow-hidden bg-elev-2"
      style={{ width: size, height: size, "--slant-h": `${size}px` } as CSSProperties}
    >
      {pictureUrl ? (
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
          className="display flex size-full items-center justify-center text-ink"
          style={{ fontSize: Math.round(size * 0.42) }}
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
        className={clsx("slant absolute inset-0", ring === "new" ? "bg-gradient-brand" : "bg-white/25")}
        style={{ "--slant-h": `${outer}px` } as CSSProperties}
        aria-hidden
      />
      <span
        className="slant absolute bg-bg"
        style={
          {
            inset: ringWidth,
            "--slant-h": `${outer - ringWidth * 2}px`,
          } as CSSProperties
        }
        aria-hidden
      />
      <span className="relative">{picture}</span>
    </span>
  );
}
