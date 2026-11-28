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
import { cleanAmountInput, formatUsd, parseUsd } from "@/lib/client/format";
import { useEnsureSession, useMyProfile, useResetOnOpen, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { blurPreview, prepareMedia, type PreparedMedia } from "@/lib/client/media";
import { useFeed } from "@/lib/client/posts";
import type { StoryAccess } from "@/lib/shared/types";

import { STORY_BACKGROUNDS, type StoryBackgroundKey } from "./story-style";

const ACCESS: StoryAccess[] = ["public", "followers", "supporters", "post_donors"];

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
  const t = useT();
  const c = t.composer;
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
      toast.error(c.badFile, { description: describeError(error) });
    }
  };

  const problem = ((): string | null => {
    if (mode === "media" && !media) return c.pickMedia;
    if (mode === "text" && !body.trim()) return c.writeSomething;
    if (access === "supporters") {
      if (!onChain) return c.claimFirst;
      if (!minSupport || minSupport <= 0n) return c.setAmount;
    }
    if (access === "post_donors" && !post) return c.pickPost;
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
      toast.success(c.live, { description: c.disappears });
      onOpenChange(false);
    } catch (error) {
      toast.error(c.failed, { description: describeError(error) });
    } finally {
      setBusy(false);
    }
  };

  const palette = STORY_BACKGROUNDS[background];

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={c.title}
      description={c.description}
      footer={
        <div>
          {problem ? (
            <p className="mb-3 text-[13px] text-warn" role="status">
              {problem}{" "}
              {access === "supporters" && !onChain ? (
                <Link href="/u/me" className="underline underline-offset-2" onClick={() => onOpenChange(false)}>
                  {c.openProfile}
                </Link>
              ) : null}
            </p>
          ) : null}
          <Button full size="lg" loading={busy} disabled={Boolean(problem)} onClick={share}>
            {c.share}
          </Button>
        </div>
      }
    >
      <div className="flex flex-wrap gap-2" role="group" aria-label={c.kindAria}>
        <Chip
          selected={mode === "media"}
          icon={<ImagePlus className="size-4" aria-hidden />}
          onClick={() => setMode("media")}
        >
          {c.media}
        </Chip>
        <Chip
          selected={mode === "text"}
          icon={<Type className="size-4" aria-hidden />}
          onClick={() => setMode("text")}
        >
          {c.text}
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
              <div className="relative mx-auto aspect-[9/16] w-44 overflow-hidden rounded-xl border border-line-strong bg-bg">
                {media.kind === "image" ? (
                  <img src={media.objectUrl} alt={c.previewAlt} className="size-full object-cover" />
                ) : (
                  <video src={media.objectUrl} muted loop autoPlay playsInline className="size-full object-cover" />
                )}
                <button
                  type="button"
                  aria-label={c.removeFile}
                  onClick={() => setMedia(null)}
                  className="on-media pressable absolute top-1.5 right-1.5 flex size-9 items-center justify-center rounded-full text-ink"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="pressable flex h-36 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/30 text-muted hover:border-white/60 hover:text-ink"
              >
                <ImagePlus className="size-6" aria-hidden />
                <span className="text-[15px] font-medium">{c.choose}</span>
                <span className="text-[12px] text-faint">{c.formats}</span>
              </button>
            )}
          </>
        ) : (
          <>
            <div
              className="flex aspect-[16/10] items-end overflow-hidden rounded-xl p-4"
              style={{ background: palette.background, color: palette.color } as CSSProperties}
            >
              <textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                maxLength={280}
                rows={3}
                placeholder={c.textPlaceholder}
                aria-label={c.textAria}
                className="display w-full resize-none bg-transparent text-2xl outline-none placeholder:text-current placeholder:opacity-50"
                style={{ fontSize: 24 }}
              />
            </div>
            <div className="mt-4 flex gap-3 px-1" role="radiogroup" aria-label={c.background}>
              {(Object.keys(STORY_BACKGROUNDS) as StoryBackgroundKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={background === key}
                  aria-label={c.backgrounds[key]}
                  onClick={() => setBackground(key)}
                  className={clsx(
                    // A round swatch. The chosen one gets a white ring with a gap, the others
                    // a hairline so that the dark swatch does not vanish.
                    "pressable relative size-9 rounded-full",
                    background === key
                      ? "shadow-[0_0_0_2px_var(--color-elev),0_0_0_4px_#fff]"
                      : "shadow-[inset_0_0_0_1px_rgb(255_255_255/0.28)] hover:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.7)]",
                  )}
                  style={{ background: STORY_BACKGROUNDS[key].background }}
                />
              ))}
            </div>
          </>
        )}
      </div>

      <fieldset className="mt-6">
        <legend className="mb-2 text-[13px] font-medium">{c.who}</legend>
        <div className="flex flex-col gap-1.5" role="radiogroup">
          {ACCESS.map((value) => {
            const option = { value, ...c.access[value] };
            const selected = access === option.value;
            return (
              <div key={option.value}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setAccess(option.value)}
                  className={clsx(
                    "pressable flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-left",
                    selected
                      ? "border-white bg-white text-black"
                      : "border-line-strong bg-white/4 hover:border-white/40",
                    // The settings of the chosen level hang under it as one block.
                    selected &&
                      (option.value === "supporters" || option.value === "post_donors") &&
                      "rounded-b-none",
                  )}
                >
                  {option.value === "public" ? null : (
                    <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
                  )}
                  <span className="min-w-0">
                    <span className="block font-medium">{option.label}</span>
                    <span className={clsx("block text-[13px] leading-snug", selected ? "text-black/70" : "text-muted")}>
                      {option.hint}
                    </span>
                  </span>
                </button>

                {selected && option.value === "supporters" ? (
                  <div className="rounded-b-lg border-x border-b border-line-strong px-4 py-4">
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
                        onChange={(event) => setThreshold(cleanAmountInput(event.target.value))}
                        inputMode="decimal"
                        autoComplete="off"
                        enterKeyHint="done"
                        className="stat w-full min-w-0 bg-transparent px-2 py-2.5 outline-none"
                        style={{ fontSize: 24 }}
                      />
                      <span className="pr-4 text-[13px] whitespace-nowrap text-muted">{c.ofSupport}</span>
                    </div>
                    <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
                      {THRESHOLDS.map((value) => (
                        <Chip key={value} selected={threshold === value} onClick={() => setThreshold(value)}>
                          ${value}
                        </Chip>
                      ))}
                    </div>
                    <p className="mt-3 text-[13px] leading-snug text-muted">
                      {c.blurredNote(
                        <span className="text-ink">
                          {c.tipQuote(minSupport ? formatUsd(minSupport) : "$…")}
                        </span>,
                      )}
                    </p>
                  </div>
                ) : null}

                {selected && option.value === "post_donors" ? (
                  <div className="rounded-b-lg border-x border-b border-line-strong px-4 py-4">
                    {ownPosts.length === 0 ? (
                      <p className="text-[13px] text-muted">{c.noPosts}</p>
                    ) : (
                      <>
                        <label htmlFor="story-post" className="mb-2 block text-[13px] font-medium">
                          {c.post}
                        </label>
                        <select
                          id="story-post"
                          value={post}
                          onChange={(event) => setPost(event.target.value)}
                          className={inputClass}
                        >
                          <option value="">{c.choosePost}</option>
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
