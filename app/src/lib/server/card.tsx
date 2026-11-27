import "server-only";

import { ImageResponse } from "next/og";
import type { ReactElement } from "react";

import type { PostDto, ProfileDto } from "@/lib/shared/types";

import { formatActionUsd } from "./actions";

/**
 * Square preview cards (PNG) for posts and profiles. Blink clients show them as the picture
 * of an Action; they are drawn from the same on-chain numbers as the app, in the same visual
 * language: a black stage, one soft glow in the colour of the kind, the number as the loudest
 * thing, labels small and tracked out.
 */

const SIZE = 800;
const INK = "#ffffff";
const MUTED = "#ababba";
const BG = "#000000";
const LINE = "rgba(236,228,253,0.22)";

/** Glow of a kind as `r,g,b`, and how strong it is. Green is weaker: it also means "state". */
const GLOW: Record<PostDto["kind"], { rgb: string; strength: number }> = {
  ask: { rgb: "153,69,255", strength: 0.62 },
  promise: { rgb: "20,241,149", strength: 0.4 },
  auction: { rgb: "220,31,255", strength: 0.5 },
};

const KIND: Record<PostDto["kind"], string> = {
  ask: "Ask",
  promise: "Promise",
  auction: "Auction",
};

function Frame({ glow, children }: { glow: { rgb: string; strength: number }; children: ReactElement[] }) {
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
      {/* One soft light from the top right: the only decoration. */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: SIZE,
          height: SIZE,
          display: "flex",
          backgroundImage: `radial-gradient(circle at 84% 4%, rgba(${glow.rgb},${glow.strength}) 0%, rgba(${glow.rgb},0) 58%)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 520,
          display: "flex",
          background: "linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.9) 55%, rgba(0,0,0,0) 100%)",
        }}
      />
      {children}
    </div>
  );
}

function Brand({ tag }: { tag: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", position: "relative" }}>
      {/* The mark: two slanted bars. It is the one slanted shape on the card. */}
      <div style={{ display: "flex", width: 14, height: 40, background: "#9945ff", transform: "skewX(15deg)" }} />
      <div
        style={{
          display: "flex",
          width: 14,
          height: 40,
          marginLeft: 11,
          background: INK,
          transform: "skewX(-15deg)",
        }}
      />
      <div style={{ display: "flex", marginLeft: 18, fontSize: 38, letterSpacing: -1.5 }}>Vouch</div>
      <div
        style={{
          display: "flex",
          marginLeft: 22,
          padding: "7px 18px",
          border: `2px solid ${LINE}`,
          borderRadius: 999,
          color: INK,
          fontSize: 20,
          letterSpacing: 3,
          textTransform: "uppercase",
        }}
      >
        {tag}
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
    <Frame glow={GLOW[post.kind]}>
      <Brand tag={KIND[post.kind]} />
      <div style={{ display: "flex", flexDirection: "column", position: "relative" }}>
        <div style={{ display: "flex", fontSize: 30, color: MUTED }}>{author}</div>
        <div
          style={{
            display: "flex",
            marginTop: 12,
            fontSize: post.title.length > 44 ? 54 : 66,
            lineHeight: 1.06,
            letterSpacing: -2.2,
          }}
        >
          {clip(post.title, 80)}
        </div>

        {post.kind === "auction" ? (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
            <div style={{ display: "flex", alignItems: "flex-end" }}>
              <div style={{ display: "flex", fontSize: 96, lineHeight: 1, letterSpacing: -4 }}>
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
              <div style={{ display: "flex", fontSize: 96, lineHeight: 1, letterSpacing: -4 }}>
                {formatActionUsd(raised)}
              </div>
              <div style={{ display: "flex", marginLeft: 16, marginBottom: 12, fontSize: 30, color: MUTED }}>
                of {formatActionUsd(goal)}
              </div>
            </div>
            {/* The funding bar of the app: a thin rounded track, the gradient as its fill. */}
            <div
              style={{
                display: "flex",
                marginTop: 26,
                width: 688,
                height: 12,
                borderRadius: 999,
                overflow: "hidden",
                background: "rgba(255,255,255,0.12)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  width: `${percent}%`,
                  height: 12,
                  borderRadius: 999,
                  background: "linear-gradient(90deg, #9945ff 0%, #14f195 100%)",
                }}
              />
            </div>
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", marginTop: 30, fontSize: 24, color: MUTED }}>
          <div
            style={{ display: "flex", width: 10, height: 10, marginRight: 14, borderRadius: 999, background: "#14f195" }}
          />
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
    <Frame glow={GLOW.ask}>
      <Brand tag="Creator" />
      <div style={{ display: "flex", flexDirection: "column", position: "relative" }}>
        {/* A round avatar inside the gradient ring of the story row. */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 144,
            height: 144,
            borderRadius: 999,
            backgroundImage: "linear-gradient(135deg, #9945ff 0%, #14f195 100%)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 134,
              height: 134,
              borderRadius: 999,
              background: BG,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 120,
                height: 120,
                borderRadius: 999,
                background: "#1b1b22",
                fontSize: 54,
              }}
            >
              {(name.replace(/^@/, "")[0] ?? "?").toUpperCase()}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", marginTop: 30, fontSize: 68, lineHeight: 1.05, letterSpacing: -2.4 }}>
          {clip(name, 26)}
        </div>
        <div style={{ display: "flex", marginTop: 8, fontSize: 30, color: MUTED }}>@{profile.username}</div>

        <div style={{ display: "flex", marginTop: 36 }}>
          <div style={{ display: "flex", flexDirection: "column", marginRight: 56 }}>
            <div style={{ display: "flex", fontSize: 60, lineHeight: 1, letterSpacing: -2.4 }}>
              {formatActionUsd(profile.totalReceived)}
            </div>
            <div style={{ display: "flex", marginTop: 10, fontSize: 24, color: MUTED }}>received on-chain</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 60, lineHeight: 1, letterSpacing: -2.4 }}>
              {judged === 0 ? "0" : `${profile.promisesKept}/${judged}`}
            </div>
            <div style={{ display: "flex", marginTop: 10, fontSize: 24, color: MUTED }}>promises kept</div>
          </div>
        </div>
      </div>
    </Frame>,
  );
}
