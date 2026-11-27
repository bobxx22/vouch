"use client";

import { Lock, Plus } from "lucide-react";
import { type CSSProperties, useState } from "react";

import { Avatar } from "@/components/ui/avatar";
import { handleOf } from "@/lib/client/format";
import { useSession, useWallet } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { useStoryTray } from "@/lib/client/stories";
import type { AuthorDto } from "@/lib/shared/types";

import { StoryComposer } from "./story-composer";
import { StoryViewer } from "./story-viewer";

/**
 * Row of creators with active stories, above the feed. A gradient ring means there is
 * something new; the lock marks creators with supporter-only stories.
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
      <ul className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
        {wallet ? (
          <li className="shrink-0">
            <button
              type="button"
              onClick={() => setComposing(true)}
              className="pressable group flex w-[76px] flex-col items-center gap-1.5 py-1 outline-none"
            >
              <span
                className="slant flex size-[66px] items-center justify-center bg-elev-2 text-ink group-hover:bg-[#262633] group-focus-visible:bg-white group-focus-visible:text-black"
                style={{ "--slant-h": "66px" } as CSSProperties}
              >
                <Plus className="size-6" aria-hidden />
              </span>
              <span className="w-full truncate text-center text-[12px] font-semibold text-muted">
                {t.stories.addStory}
              </span>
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
                className="pressable group relative flex w-[76px] flex-col items-center gap-1.5 py-1 outline-none"
              >
                <span className="relative">
                  <Avatar author={item.author} size={56} ring={item.hasUnseen ? "new" : "seen"} />
                  {item.hasLocked ? (
                    <span
                      className="slant absolute -right-1 -bottom-1 flex h-5 w-6 items-center justify-center bg-white text-black [--slant-h:1.25rem]"
                      aria-hidden
                    >
                      <Lock className="size-3" />
                    </span>
                  ) : null}
                </span>
                <span className="w-full truncate text-center text-[12px] font-semibold text-muted group-hover:text-ink group-focus-visible:text-ink">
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
      <StoryComposer open={composing} onOpenChange={setComposing} />
    </section>
  );
}
