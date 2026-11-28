"use client";

import { clsx } from "clsx";
import {
  AtSign,
  CalendarDays,
  ChevronLeft,
  Clock,
  HandCoins,
  Link2,
  Lock,
} from "lucide-react";
import { type ReactNode, useState } from "react";

import { KindTag } from "@/components/post/post-bits";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { inputClass } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { AppLink as Link } from "@/components/ui/sensitive";
import { maskIfStreamer } from "@/lib/client/streamer";
import { api, ApiClientError } from "@/lib/client/api";
import { cleanAmountInput, formatUsd, parseUsd } from "@/lib/client/format";
import { useResetOnOpen } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { acceptsMoney } from "@/lib/client/posts";
import { isWebUrl, type StoryLayer } from "@/lib/shared/story-overlay";
import type { PostDto, StoryAccess } from "@/lib/shared/types";

type Placement = "id" | "x" | "y" | "scale" | "rotation";

/** A new layer without its place: the editor puts it in the middle of the frame. */
export type LayerDraft = StoryLayer extends infer Layer
  ? Layer extends StoryLayer
    ? Omit<Layer, Placement>
    : never
  : never;

const EMOJI = [
  "🔥", "❤️", "🙏", "🚀", "🎉", "💜", "💚", "✨", "😂", "😭", "🥹", "😍",
  "👀", "💯", "🫶", "👏", "🤝", "🏃", "🎮", "🎧", "🐶", "☕", "🌱", "⚡",
];

type Mode = "menu" | "donate" | "mention" | "link";

/**
 * Stickers for a story. Support, Mention and Link do something when a viewer taps them; the
 * supporters badge marks a gated story; time, date and emoji are decoration (drawn into a
 * photo when it is shared).
 */
export function StickerSheet({
  open,
  onOpenChange,
  onAdd,
  posts,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (layer: LayerDraft) => void;
  /** The creator's own posts; only the open ones can be supported from a story. */
  posts: PostDto[];
}) {
  const t = useT();
  const e = t.editor;
  const [mode, setMode] = useState<Mode>("menu");
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useResetOnOpen(open, () => {
    setMode("menu");
    setValue("");
    setError(null);
  });

  const go = (next: Mode) => {
    setMode(next);
    setValue("");
    setError(null);
  };

  const add = (layer: LayerDraft) => {
    onAdd(layer);
    onOpenChange(false);
  };

  const addMention = async () => {
    const username = value.trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return setError(e.mentionInvalid);
    setChecking(true);
    try {
      const { profile } = await api.profile(username);
      if (!profile.onChain || profile.username !== username) return setError(e.mentionMissing);
      add({ type: "mention", username });
    } catch (failure) {
      setError(
        failure instanceof ApiClientError && failure.status === 404 ? e.mentionMissing : t.common.tryAgain,
      );
    } finally {
      setChecking(false);
    }
  };

  const addLink = () => {
    const typed = value.trim();
    const url = /^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`;
    if (!typed || !isWebUrl(url) || url.length > 200) return setError(e.linkInvalid);
    add({ type: "link", url });
  };

  const openPosts = posts.filter((post) => acceptsMoney(post));
  const back = (
    <button
      type="button"
      onClick={() => go("menu")}
      className="pressable -ml-1 mb-3 inline-flex items-center gap-1 rounded-sm text-[14px] font-medium text-muted hover:text-ink"
    >
      <ChevronLeft className="size-4" aria-hidden />
      {e.stickers}
    </button>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={e.stickers}>
      {mode === "menu" ? (
        <>
          <div className="cells grid-cols-2 overflow-hidden rounded-xl border border-line [--cell-bg:var(--color-elev)] sm:grid-cols-3">
            <Tile icon={<HandCoins className="size-5" aria-hidden />} label={e.sticker.donate} hint={e.sticker.donateHint} onClick={() => go("donate")} />
            <Tile icon={<AtSign className="size-5" aria-hidden />} label={e.sticker.mention} hint={e.sticker.mentionHint} onClick={() => go("mention")} />
            <Tile icon={<Link2 className="size-5" aria-hidden />} label={e.sticker.link} hint={e.sticker.linkHint} onClick={() => go("link")} />
            <Tile icon={<Lock className="size-5" aria-hidden />} label={e.sticker.supporters} hint={e.sticker.supportersHint} onClick={() => add({ type: "supporters" })} />
            <Tile
              icon={<Clock className="size-5" aria-hidden />}
              label={e.sticker.time}
              hint={e.sticker.decorHint}
              onClick={() => add({ type: "clock", style: "time", ts: Math.floor(Date.now() / 1000) })}
            />
            <Tile
              icon={<CalendarDays className="size-5" aria-hidden />}
              label={e.sticker.date}
              hint={e.sticker.decorHint}
              onClick={() => add({ type: "clock", style: "date", ts: Math.floor(Date.now() / 1000) })}
            />
          </div>
          <p className="eyebrow mt-6 mb-3 text-faint">{e.sticker.emoji}</p>
          <div className="grid grid-cols-6 gap-1 sm:grid-cols-8">
            {EMOJI.map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-label={emoji}
                onClick={() => add({ type: "emoji", emoji })}
                className="pressable flex aspect-square items-center justify-center rounded-lg text-[28px] hover:bg-white/8"
              >
                {emoji}
              </button>
            ))}
          </div>
        </>
      ) : mode === "donate" ? (
        <div>
          {back}
          <p className="mb-3 text-[14px] text-muted">{e.sticker.donatePick}</p>
          {openPosts.length === 0 ? (
            <p className="rounded-xl border border-line px-4 py-6 text-[14px] text-muted">
              {e.sticker.noOpenPosts}{" "}
              <Link href="/create" className="text-ink underline underline-offset-4" onClick={() => onOpenChange(false)}>
                {t.common.createPost}
              </Link>
            </p>
          ) : (
            <ul className="flex flex-col border-t border-line">
              {openPosts.map((post) => (
                <li key={post.address}>
                  <button
                    type="button"
                    onClick={() => add({ type: "donate", post: post.address })}
                    className="pressable flex w-full items-center gap-3 border-b border-line py-3.5 text-left hover:bg-white/4"
                  >
                    <KindTag kind={post.kind} />
                    <span className="min-w-0 flex-1 truncate font-medium">{maskIfStreamer(post.title)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <form
          // The check below is ours: it accepts "example.com" and adds the https:// itself.
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (mode === "mention") void addMention();
            else addLink();
          }}
        >
          {back}
          <label htmlFor="sticker-input" className="mb-2 block text-[13px] font-medium">
            {mode === "mention" ? e.sticker.mentionLabel : e.sticker.linkLabel}
          </label>
          <div className="flex gap-2">
            <input
              id="sticker-input"
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                setError(null);
              }}
              placeholder={mode === "mention" ? "@username" : "https://"}
              type={mode === "link" ? "url" : "text"}
              inputMode={mode === "link" ? "url" : "text"}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="off"
              enterKeyHint="done"
              maxLength={mode === "link" ? 200 : 21}
              autoFocus
              className={inputClass}
            />
            <Button type="submit" loading={checking}>
              {e.add}
            </Button>
          </div>
          {error ? (
            <p className="mt-2 text-[13px] text-danger" role="alert">
              {error}
            </p>
          ) : (
            <p className="mt-2 text-[13px] text-muted">
              {mode === "mention" ? e.sticker.mentionHint : e.sticker.linkHint}
            </p>
          )}
        </form>
      )}
    </Sheet>
  );
}

function Tile({
  icon,
  label,
  hint,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="pressable flex min-h-24 flex-col items-start gap-2 p-4 text-left hover:bg-white/4"
    >
      <span className="text-ink">{icon}</span>
      <span className="text-[15px] font-medium">{label}</span>
      <span className="text-[12px] leading-snug text-muted">{hint}</span>
    </button>
  );
}

const ACCESS: StoryAccess[] = ["public", "followers", "supporters", "post_donors"];
const THRESHOLDS = ["1", "5", "20", "50"];

/** Who may open the story: the same four levels the server checks. */
export function AudienceSheet({
  open,
  onOpenChange,
  access,
  onAccess,
  threshold,
  onThreshold,
  post,
  onPost,
  posts,
  onChain,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  access: StoryAccess;
  onAccess: (access: StoryAccess) => void;
  threshold: string;
  onThreshold: (value: string) => void;
  post: string;
  onPost: (address: string) => void;
  posts: PostDto[];
  onChain: boolean;
}) {
  const t = useT();
  const c = t.composer;
  const minSupport = parseUsd(threshold);
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={c.who}
      footer={
        <Button full size="lg" onClick={() => onOpenChange(false)}>
          {t.editor.done}
        </Button>
      }
    >
      <div className="flex flex-col gap-1.5" role="radiogroup" aria-label={c.who}>
        {ACCESS.map((value) => {
          const option = c.access[value];
          const selected = access === value;
          const expands = selected && (value === "supporters" || value === "post_donors");
          return (
            <div key={value}>
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onAccess(value)}
                className={clsx(
                  "pressable flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-left",
                  selected ? "border-white bg-white text-black" : "border-line-strong bg-white/4 hover:border-white/40",
                  expands && "rounded-b-none",
                )}
              >
                {value === "public" ? null : <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />}
                <span className="min-w-0">
                  <span className="block font-medium">{option.label}</span>
                  <span className={clsx("block text-[13px] leading-snug", selected ? "text-black/70" : "text-muted")}>
                    {option.hint}
                  </span>
                </span>
              </button>

              {selected && value === "supporters" ? (
                <div className="rounded-b-lg border-x border-b border-line-strong px-4 py-4">
                  {!onChain ? (
                    <p className="mb-3 text-[13px] text-warn">
                      {c.claimFirst}{" "}
                      <Link href="/u/me" className="underline underline-offset-2" onClick={() => onOpenChange(false)}>
                        {c.openProfile}
                      </Link>
                    </p>
                  ) : null}
                  <label htmlFor="story-threshold" className="mb-2 block text-[13px] font-medium">
                    {c.unlocksAt}
                  </label>
                  <div className="flex items-center rounded-lg border border-line-strong bg-white/4 transition-colors duration-200 focus-within:border-white/70">
                    <span className="stat pl-4 text-2xl font-normal text-faint" aria-hidden>
                      $
                    </span>
                    <input
                      id="story-threshold"
                      value={threshold}
                      onChange={(event) => onThreshold(cleanAmountInput(event.target.value))}
                      inputMode="decimal"
                      autoComplete="off"
                      enterKeyHint="done"
                      className="stat w-full min-w-0 bg-transparent px-2 py-2.5 outline-none"
                      style={{ fontSize: 24 }}
                    />
                    <span className="pr-4 text-[13px] whitespace-nowrap text-muted">{c.ofSupport}</span>
                  </div>
                  <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
                    {THRESHOLDS.map((amount) => (
                      <Chip key={amount} selected={threshold === amount} onClick={() => onThreshold(amount)}>
                        ${amount}
                      </Chip>
                    ))}
                  </div>
                  <p className="mt-3 text-[13px] leading-snug text-muted">
                    {c.blurredNote(
                      <span className="text-ink">{c.tipQuote(minSupport ? formatUsd(minSupport) : "$…")}</span>,
                    )}
                  </p>
                </div>
              ) : null}

              {selected && value === "post_donors" ? (
                <div className="rounded-b-lg border-x border-b border-line-strong px-4 py-4">
                  {posts.length === 0 ? (
                    <p className="text-[13px] text-muted">{c.noPosts}</p>
                  ) : (
                    <>
                      <label htmlFor="story-post" className="mb-2 block text-[13px] font-medium">
                        {c.post}
                      </label>
                      <select
                        id="story-post"
                        value={post}
                        onChange={(event) => onPost(event.target.value)}
                        className={inputClass}
                      >
                        <option value="">{c.choosePost}</option>
                        {posts.map((entry) => (
                          <option key={entry.address} value={entry.address}>
                            {maskIfStreamer(entry.title)}
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}

/** "Discard this story?" when the editor is closed with work in it. */
export function DiscardSheet({
  open,
  onOpenChange,
  onDiscard,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDiscard: () => void;
}) {
  const e = useT().editor;
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={e.discardTitle}
      description={e.discardBody}
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={() => onOpenChange(false)}>
            {e.keepEditing}
          </Button>
          <Button variant="danger" className="flex-1" onClick={onDiscard}>
            {e.discard}
          </Button>
        </div>
      }
    >
      <span />
    </Sheet>
  );
}
