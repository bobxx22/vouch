import "server-only";

import { ImageResponse } from "next/og";
import type { CSSProperties, ReactElement } from "react";

import type { PostDto, ProfileDto } from "@/lib/shared/types";

import { formatActionUsd } from "./actions";

/**
 * Square preview cards (PNG) for posts and profiles. Blink clients show them as the picture
 * of an Action; they are drawn from the same on-chain numbers as the app.
 */

const SIZE = 800;
const INK = "#ffffff";
const MUTED = "#a8aab2";
const BG = "#040407";

const ACCENT: Record<PostDto["kind"], string> = {
  ask: "#9945ff",
  promise: "#14f195",
  auction: "#dc1fff",
};

const KIND: Record<PostDto["kind"], string> = {
  ask: "Ask",
  promise: "Promise",
  auction: "Auction",
};

/** The bundled font has one weight; a hairline shadow in the text colour thickens headings. */
function heavy(color: string): CSSProperties {
  return { color, textShadow: `1.2px 0 0 ${color}, -1.2px 0 0 ${color}` };
}

function Frame({ accent, children }: { accent: string; children: ReactElement[] }) {
  return (
    <div
      style={{
        width: SIZE,
        height: SIZE,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: BG,
        color: INK,
        padding: 56,
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* One large slanted shape: the only decoration. */}
      <div
        style={{
          position: "absolute",
          top: -80,
          right: -120,
          width: 520,
          height: 470,
          background: accent,
          transform: "skewX(-17deg)",
          display: "flex",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: -80,
          right: -330,
          width: 520,
          height: 470,
          background: "rgba(255,255,255,0.14)",
          transform: "skewX(-17deg)",
          display: "flex",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 560,
          display: "flex",
          background: "linear-gradient(to top, rgba(4,4,7,1) 0%, rgba(4,4,7,0.92) 55%, rgba(4,4,7,0) 100%)",
        }}
      />
      {children}
    </div>
  );
}

function Brand({ tag }: { tag: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", position: "relative" }}>
      <div style={{ display: "flex", width: 16, height: 44, background: "#9945ff", transform: "skewX(15deg)" }} />
      <div
        style={{
          display: "flex",
          width: 16,
          height: 44,
          marginLeft: 12,
          background: INK,
          transform: "skewX(-15deg)",
        }}
      />
      <div style={{ display: "flex", marginLeft: 18, fontSize: 40, letterSpacing: -1.5, ...heavy(INK) }}>
        Vouch
      </div>
      <div
        style={{
          display: "flex",
          marginLeft: 22,
          padding: "6px 18px",
          background: INK,
          color: "#000000",
          fontSize: 24,
          transform: "skewX(-17deg)",
        }}
      >
        {/* The shape is slanted, the word inside it is not. */}
        <div style={{ display: "flex", transform: "skewX(17deg)" }}>{tag}</div>
      </div>
    </div>
  );
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function respond(element: ReactElement): ImageResponse {
  return new ImageResponse(element, {
    width: SIZE,
    height: SIZE,
    headers: { "Cache-Control": "public, max-age=30, s-maxage=30" },
  });
}

export function postCard(post: PostDto): ImageResponse {
  const pot = (post.auction?.options ?? []).reduce((sum, option) => sum + BigInt(option.amount), 0n);
  const goal = BigInt(post.goalAmount);
  const raised = BigInt(post.raisedAmount);
  const percent = goal > 0n ? Math.min(100, Number((raised * 100n) / goal)) : 0;
  const author = post.author.username ? `@${post.author.username}` : `${post.creator.slice(0, 4)}…${post.creator.slice(-4)}`;
  const top = [...(post.auction?.options ?? [])]
    .sort((a, b) => Number(BigInt(b.amount) - BigInt(a.amount)))
    .slice(0, 3);

  return respond(
    <Frame accent={ACCENT[post.kind]}>
      <Brand tag={KIND[post.kind]} />
      <div style={{ display: "flex", flexDirection: "column", position: "relative" }}>
        <div style={{ display: "flex", fontSize: 30, color: MUTED }}>{author}</div>
        <div
          style={{
            display: "flex",
            marginTop: 12,
            fontSize: post.title.length > 44 ? 54 : 66,
            lineHeight: 1.06,
            letterSpacing: -2,
            ...heavy(INK),
          }}
        >
          {clip(post.title, 80)}
        </div>

        {post.kind === "auction" ? (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
            <div style={{ display: "flex", alignItems: "flex-end" }}>
              <div style={{ display: "flex", fontSize: 96, lineHeight: 1, letterSpacing: -4, ...heavy(INK) }}>
                {formatActionUsd(pot)}
              </div>
              <div style={{ display: "flex", marginLeft: 16, marginBottom: 12, fontSize: 30, color: MUTED }}>
                in the pot
              </div>
            </div>
            <div style={{ display: "flex", marginTop: 20, fontSize: 28, color: MUTED }}>
              {top.length > 0
                ? clip(top.map((option) => `${option.label} ${formatActionUsd(option.amount)}`).join("  ·  "), 60)
                : "No options backed yet"}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
            <div style={{ display: "flex", alignItems: "flex-end" }}>
              <div style={{ display: "flex", fontSize: 96, lineHeight: 1, letterSpacing: -4, ...heavy(INK) }}>
                {formatActionUsd(raised)}
              </div>
              <div style={{ display: "flex", marginLeft: 16, marginBottom: 12, fontSize: 30, color: MUTED }}>
                of {formatActionUsd(goal)}
              </div>
            </div>
            <div
              style={{
                display: "flex",
                marginTop: 24,
                marginLeft: 6,
                width: 676,
                height: 18,
                background: "rgba(255,255,255,0.14)",
                transform: "skewX(-17deg)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  width: `${percent}%`,
                  height: 18,
                  background: "linear-gradient(90deg, #9945ff 0%, #14f195 100%)",
                }}
              />
            </div>
          </div>
        )}

        <div style={{ display: "flex", marginTop: 30, fontSize: 24, color: MUTED }}>
          {post.kind === "ask" && post.fundingMode === "keepWhatYouRaise"
            ? "Paid in USDC on Solana devnet"
            : "Held in escrow on Solana devnet"}
        </div>
      </div>
    </Frame>,
  );
}

export function profileCard(profile: ProfileDto): ImageResponse {
  const judged = profile.promisesKept + profile.promisesBroken;
  const name = profile.displayName ?? `@${profile.username}`;
  return respond(
    <Frame accent="#9945ff">
      <Brand tag="Creator" />
      <div style={{ display: "flex", flexDirection: "column", position: "relative" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 132,
            height: 132,
            marginLeft: 18,
            background: "#1b1b24",
            fontSize: 68,
            transform: "skewX(-17deg)",
            ...heavy(INK),
          }}
        >
          <div style={{ display: "flex", transform: "skewX(17deg)" }}>
            {(name.replace(/^@/, "")[0] ?? "?").toUpperCase()}
          </div>
        </div>
        <div style={{ display: "flex", marginTop: 30, fontSize: 68, lineHeight: 1.05, letterSpacing: -2, ...heavy(INK) }}>
          {clip(name, 26)}
        </div>
        <div style={{ display: "flex", marginTop: 8, fontSize: 30, color: MUTED }}>@{profile.username}</div>

        <div style={{ display: "flex", marginTop: 36 }}>
          <div style={{ display: "flex", flexDirection: "column", marginRight: 56 }}>
            <div style={{ display: "flex", fontSize: 60, lineHeight: 1, letterSpacing: -2, ...heavy(INK) }}>
              {formatActionUsd(profile.totalReceived)}
            </div>
            <div style={{ display: "flex", marginTop: 8, fontSize: 24, color: MUTED }}>received on-chain</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 60, lineHeight: 1, letterSpacing: -2, ...heavy(INK) }}>
              {judged === 0 ? "0" : `${profile.promisesKept}/${judged}`}
            </div>
            <div style={{ display: "flex", marginTop: 8, fontSize: 24, color: MUTED }}>promises kept</div>
          </div>
        </div>
      </div>
    </Frame>,
  );
}
