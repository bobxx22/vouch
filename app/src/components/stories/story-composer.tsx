"use client";

/* eslint-disable @next/next/no-img-element */
import { useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import { ImagePlus, Lock, Type, X } from "lucide-react";
import Link from "next/link";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { inputClass } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { api, uploadFile } from "@/lib/client/api";
import { describeError } from "@/lib/client/errors";
import { formatUsd, parseUsd } from "@/lib/client/format";
import { useEnsureSession, useMyProfile, useResetOnOpen, useWallet } from "@/lib/client/hooks";
import { blurPreview, prepareMedia, type PreparedMedia } from "@/lib/client/media";
import { useFeed } from "@/lib/client/posts";
import type { StoryAccess } from "@/lib/shared/types";

import { STORY_BACKGROUNDS, type StoryBackgroundKey } from "./story-style";

const ACCESS: { value: StoryAccess; label: string; hint: string }[] = [
  { value: "public", label: "Everyone", hint: "Anyone who opens your profile or the feed." },
  { value: "followers", label: "Followers", hint: "People who follow you." },
  {
    value: "supporters",
    label: "Supporters",
    hint: "People whose lifetime support of you, counted on-chain, reaches the amount you set.",
  },
  { value: "post_donors", label: "Backers of a post", hint: "People who backed one of your posts." },
];

const THRESHOLDS = ["1", "5", "20", "50"];

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * New story: a picture, a video or a few words, and who may open it. Media always goes to
 * private storage; viewers without access only ever get the blurred preview made here.
 */
export function StoryComposer({ open, onOpenChange }: Props) {
  const { address: wallet } = useWallet();
  const profile = useMyProfile();
  const posts = useFeed({ creator: wallet }, open && Boolean(wallet));
  const ensureSession = useEnsureSession();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<"media" | "text">("media");
  const [media, setMedia] = useState<(PreparedMedia & { objectUrl: string }) | null>(null);
  const [body, setBody] = useState("");
  const [background, setBackground] = useState<StoryBackgroundKey>("purple");
  const [access, setAccess] = useState<StoryAccess>("supporters");
  const [threshold, setThreshold] = useState("5");
  const [post, setPost] = useState("");
  const [busy, setBusy] = useState(false);

  // Start clean every time the sheet opens.
  useResetOnOpen(open, () => {
    setMode("media");
    setMedia(null);
    setBody("");
    setPost("");
  });

  // Release the preview URL when the picture changes or the sheet goes away.
  useEffect(() => {
    if (!media) return;
    return () => URL.revokeObjectURL(media.objectUrl);
  }, [media]);

  const onChain = Boolean(profile.data?.onChain);
  const ownPosts = posts.data ?? [];
  const minSupport = parseUsd(threshold);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const prepared = await prepareMedia(file);
      setMedia({ ...prepared, objectUrl: URL.createObjectURL(prepared.blob) });
    } catch (error) {
      toast.error("This file can't be used", { description: describeError(error) });
    }
  };

  const problem = ((): string | null => {
    if (mode === "media" && !media) return "Pick a picture or a video.";
    if (mode === "text" && !body.trim()) return "Write something.";
    if (access === "supporters") {
      if (!onChain) return "Claim a username first: support is counted against your on-chain profile.";
      if (!minSupport || minSupport <= 0n) return "Set the amount that unlocks this story.";
    }
    if (access === "post_donors" && !post) return "Pick the post whose backers may see this.";
    return null;
  })();

  const share = async () => {
    if (problem) return;
    setBusy(true);
    try {
      if (!(await ensureSession())) return;
      let mediaKey: string | undefined;
      let preview: string | undefined;
      if (mode === "media" && media) {
        // Stories are always uploaded privately, whatever their audience: access is decided
        // per request, and a public file could never be taken back.
        const [uploaded, blurred] = await Promise.all([
          uploadFile(media.blob, "private"),
          blurPreview(media),
        ]);
        mediaKey = uploaded.key;
        preview = blurred;
      }
      await api.createStory({
        kind: mode === "text" ? "text" : media!.kind,
        mediaKey,
        preview,
        body: mode === "text" ? body.trim() : undefined,
        background: mode === "text" ? background : undefined,
        access,
        minSupport: access === "supporters" ? minSupport!.toString() : undefined,
        post: access === "post_donors" ? post : undefined,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["story-tray"] }),
        queryClient.invalidateQueries({ queryKey: ["stories"] }),
      ]);
      toast.success("Story is live", { description: "It disappears in 24 hours." });
      onOpenChange(false);
    } catch (error) {
      toast.error("The story was not posted", { description: describeError(error) });
    } finally {
      setBusy(false);
    }
  };

  const palette = STORY_BACKGROUNDS[background];

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="New story"
      description="Visible for 24 hours."
      footer={
        <div>
          {problem ? (
            <p className="mb-3 text-[13px] text-warn" role="status">
              {problem}{" "}
              {access === "supporters" && !onChain ? (
                <Link href="/u/me" className="underline underline-offset-2" onClick={() => onOpenChange(false)}>
                  Open your profile
                </Link>
              ) : null}
            </p>
          ) : null}
          <Button full size="lg" loading={busy} disabled={Boolean(problem)} onClick={share}>
            Share story
          </Button>
        </div>
      }
    >
      <div className="flex gap-2" role="group" aria-label="Kind of story">
        <Chip
          selected={mode === "media"}
          icon={<ImagePlus className="size-4" aria-hidden />}
          onClick={() => setMode("media")}
        >
          Photo or video
        </Chip>
        <Chip
          selected={mode === "text"}
          icon={<Type className="size-4" aria-hidden />}
          onClick={() => setMode("text")}
        >
          Text
        </Chip>
      </div>

      <div className="mt-4">
        {mode === "media" ? (
          <>
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(event) => {
                void pick(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            {media ? (
              <div className="relative mx-auto aspect-[9/16] w-44 overflow-hidden border border-line-strong bg-bg">
                {media.kind === "image" ? (
                  <img src={media.objectUrl} alt="Story preview" className="size-full object-cover" />
                ) : (
                  <video src={media.objectUrl} muted loop autoPlay playsInline className="size-full object-cover" />
                )}
                <button
                  type="button"
                  aria-label="Remove this file"
                  onClick={() => setMedia(null)}
                  className="pressable absolute top-1.5 right-1.5 flex size-9 items-center justify-center bg-black/70 text-ink outline-none focus-visible:bg-black"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="pressable flex h-36 w-full flex-col items-center justify-center gap-2 border border-dashed border-line-strong text-muted outline-none hover:text-ink focus-visible:border-white"
              >
                <ImagePlus className="size-6" aria-hidden />
                <span className="text-[15px] font-semibold">Choose a photo or a video</span>
                <span className="text-[12px] text-faint">JPEG, PNG, WebP, GIF, MP4 or WebM</span>
              </button>
            )}
          </>
        ) : (
          <>
            <div
              className="flex aspect-[16/10] items-end p-4"
              style={{ background: palette.background, color: palette.color } as CSSProperties}
            >
              <textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                maxLength={280}
                rows={3}
                placeholder="Say it in a few words"
                aria-label="Story text"
                className="display w-full resize-none bg-transparent text-2xl outline-none placeholder:text-current placeholder:opacity-50"
                style={{ fontSize: 24 }}
              />
            </div>
            <div className="mt-3 flex gap-2" role="radiogroup" aria-label="Background">
              {(Object.keys(STORY_BACKGROUNDS) as StoryBackgroundKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={background === key}
                  aria-label={STORY_BACKGROUNDS[key].label}
                  onClick={() => setBackground(key)}
                  className={clsx(
                    // The outer shape is the selection frame; the colour sits inside it.
                    "slant pressable relative h-10 w-14 outline-none [--slant-h:2.5rem]",
                    background === key ? "bg-white" : "bg-white/20 hover:bg-white/45 focus-visible:bg-white/70",
                  )}
                >
                  <span
                    className="slant absolute inset-[3px] [--slant-h:calc(2.5rem-6px)]"
                    style={{ background: STORY_BACKGROUNDS[key].background }}
                    aria-hidden
                  />
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <fieldset className="mt-6">
        <legend className="mb-2 text-[13px] font-semibold">Who can open it</legend>
        <div className="flex flex-col gap-1.5" role="radiogroup">
          {ACCESS.map((option) => {
            const selected = access === option.value;
            return (
              <div key={option.value}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setAccess(option.value)}
                  className={clsx(
                    "pressable flex w-full items-start gap-3 border px-4 py-3 text-left outline-none focus-visible:border-white",
                    selected ? "border-white bg-white text-black" : "border-line-strong bg-bg",
                  )}
                >
                  {option.value === "public" ? null : (
                    <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
                  )}
                  <span className="min-w-0">
                    <span className="block font-semibold">{option.label}</span>
                    <span className={clsx("block text-[13px] leading-snug", selected ? "text-black/70" : "text-muted")}>
                      {option.hint}
                    </span>
                  </span>
                </button>

                {selected && option.value === "supporters" ? (
                  <div className="border-x border-b border-line-strong px-4 py-4">
                    <label htmlFor="story-threshold" className="mb-2 block text-[13px] font-semibold">
                      Unlocks at
                    </label>
                    <div className="flex items-center border border-line-strong bg-bg focus-within:border-white">
                      <span className="stat pl-4 text-2xl text-muted" aria-hidden>
                        $
                      </span>
                      <input
                        id="story-threshold"
                        value={threshold}
                        onChange={(event) => setThreshold(event.target.value.replace(/[^\d.]/g, ""))}
                        inputMode="decimal"
                        autoComplete="off"
                        enterKeyHint="done"
                        className="stat w-full min-w-0 bg-transparent px-2 py-2.5 outline-none"
                        style={{ fontSize: 24 }}
                      />
                      <span className="pr-4 text-[13px] whitespace-nowrap text-muted">of support</span>
                    </div>
                    <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
                      {THRESHOLDS.map((value) => (
                        <Chip key={value} selected={threshold === value} onClick={() => setThreshold(value)}>
                          ${value}
                        </Chip>
                      ))}
                    </div>
                    <p className="mt-3 text-[13px] leading-snug text-muted">
                      Everyone else sees a blurred preview and{" "}
                      <span className="text-ink">
                        “Tip {minSupport ? formatUsd(minSupport) : "$…"} to unlock”
                      </span>
                      .
                    </p>
                  </div>
                ) : null}

                {selected && option.value === "post_donors" ? (
                  <div className="border-x border-b border-line-strong px-4 py-4">
                    {ownPosts.length === 0 ? (
                      <p className="text-[13px] text-muted">You have no posts yet.</p>
                    ) : (
                      <>
                        <label htmlFor="story-post" className="mb-2 block text-[13px] font-semibold">
                          Post
                        </label>
                        <select
                          id="story-post"
                          value={post}
                          onChange={(event) => setPost(event.target.value)}
                          className={inputClass}
                        >
                          <option value="">Choose a post</option>
                          {ownPosts.map((entry) => (
                            <option key={entry.address} value={entry.address}>
                              {entry.title}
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
      </fieldset>
    </Sheet>
  );
}
