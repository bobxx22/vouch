"use client";

import { Lock, Plus } from "lucide-react";
import { useState } from "react";

import { Avatar } from "@/components/ui/avatar";
import { handleOf } from "@/lib/client/format";
import { useSession, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { useStoryTray } from "@/lib/client/stories";
import type { AuthorDto } from "@/lib/shared/types";

import { StoryEditor } from "./story-editor";
import { StoryViewer } from "./story-viewer";

/** One entry of the row: a ring and a name under it. Every entry has the same footprint. */
const ITEM = "pressable group relative flex w-[74px] flex-col items-center gap-2 rounded-xl py-1";
const NAME = "w-full truncate text-center text-[12px] text-muted transition-colors duration-200";

/**
 * Row of creators with active stories, above the feed. A gradient ring means there is
 * something new; the lock marks creators with supporter-only stories. Adding a story is the
 * first ring of the same row: dashed, with a plus where the picture would be.
 */
export function StoryTray() {
  const { address: wallet } = useWallet();
  const session = useSession();
  const tray = useStoryTray(session.wallet);
  const t = useT();

  // The list is frozen when the player opens, so a background refresh cannot reshuffle it.
  const [viewing, setViewing] = useState<{ creators: AuthorDto[]; index: number } | null>(null);
  const [composing, setComposing] = useState(false);

  const items = tray.data ?? [];
  if (!wallet && items.length === 0) return null;

  return (
    <section aria-label={t.stories.tray} data-story-tray>
      <ul className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 py-1 lg:mx-0 lg:gap-2.5 lg:px-1">
        {wallet ? (
          <li className="shrink-0">
            <button type="button" onClick={() => setComposing(true)} className={ITEM}>
              {/* Same outer size as an avatar with its ring (56 + ring + gap). */}
              <span className="flex size-[66px] items-center justify-center rounded-full border border-dashed border-white/30 text-muted transition-colors duration-200 group-hover:border-white/60 group-hover:text-ink">
                <Plus className="size-5" aria-hidden />
              </span>
              <span className={`${NAME} group-hover:text-ink`}>{t.stories.addStory}</span>
            </button>
          </li>
        ) : null}

        {items.map((item, index) => {
          const own = item.author.wallet === wallet;
          return (
            <li key={item.author.wallet} className="shrink-0">
              <button
                type="button"
                onClick={() => setViewing({ creators: items.map((entry) => entry.author), index })}
                aria-label={t.stories.trayAria(handleOf(item.author), item.hasUnseen, item.hasLocked)}
                className={ITEM}
              >
                <span className="relative">
                  <Avatar author={item.author} size={56} ring={item.hasUnseen ? "new" : "seen"} />
                  {item.hasLocked ? (
                    <span
                      className="absolute -right-0.5 -bottom-0.5 flex size-[22px] items-center justify-center rounded-full bg-elev-3 text-ink ring-2 ring-bg"
                      aria-hidden
                    >
                      <Lock className="size-3" />
                    </span>
                  ) : null}
                </span>
                <span className={`${NAME} group-hover:text-ink`}>
                  {own ? t.stories.you : handleOf(item.author)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <StoryViewer
        creators={viewing?.creators ?? []}
        startIndex={viewing?.index ?? 0}
        open={viewing !== null}
        onClose={() => setViewing(null)}
      />
      <StoryEditor open={composing} onClose={() => setComposing(false)} />
    </section>
  );
}
