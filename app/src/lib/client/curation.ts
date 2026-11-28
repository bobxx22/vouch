import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { toast } from "sonner";

import type { ReportReason } from "@/lib/shared/curation";
import type { PostDto } from "@/lib/shared/types";

import { api } from "./api";
import { apiErrorMessage } from "./errors";
import { handleOf } from "./format";
import { useEnsureSession } from "./hooks";
import { getT } from "./i18n";
import { updatePostInFeeds } from "./posts";

/**
 * The "…" menu of a post, on the client. Hiding a post or muting its creator takes effect on
 * screen at once (the lists filter through this store) and is stored on the server, which
 * leaves the same posts out of every later page. Each comes with an Undo.
 */

type State = { hiddenPosts: ReadonlySet<string>; mutedCreators: ReadonlySet<string> };

let state: State = { hiddenPosts: new Set(), mutedCreators: new Set() };
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const EMPTY: State = { hiddenPosts: new Set(), mutedCreators: new Set() };

/** What this session hid or muted so far; the server already leaves both out of new pages. */
export function useCuration(): State {
  return useSyncExternalStore(subscribe, () => state, () => EMPTY);
}

/** Whether a post should be left out of the lists on screen. */
export function isCurated(post: PostDto, curation: State): boolean {
  return curation.hiddenPosts.has(post.address) || curation.mutedCreators.has(post.author.wallet);
}

function toggle(key: keyof State, value: string, on: boolean) {
  const next = new Set(state[key]);
  if (on) next.add(value);
  else next.delete(value);
  set({ ...state, [key]: next });
}

export function usePostActions() {
  const ensureSession = useEnsureSession();
  const queryClient = useQueryClient();

  const save = useCallback(
    async (post: PostDto, saved: boolean) => {
      if (!(await ensureSession())) return;
      const restore = updatePostInFeeds(queryClient, post.address, (current) => ({ ...current, saved }));
      try {
        await api.save(post.address, saved);
        void queryClient.invalidateQueries({ queryKey: ["saved"] });
        toast.success(saved ? getT().postMenu.saved : getT().postMenu.unsaved);
      } catch (error) {
        restore();
        toast.error(apiErrorMessage(error, getT().postMenu.failed));
      }
    },
    [ensureSession, queryClient],
  );

  const hide = useCallback(
    async (post: PostDto) => {
      if (!(await ensureSession())) return;
      toggle("hiddenPosts", post.address, true);
      try {
        await api.hide(post.address, true);
        toast.success(getT().postMenu.hidden, {
          action: {
            label: getT().postMenu.undo,
            onClick: () => {
              toggle("hiddenPosts", post.address, false);
              void api.hide(post.address, false).catch(() => undefined);
            },
          },
        });
      } catch (error) {
        toggle("hiddenPosts", post.address, false);
        toast.error(apiErrorMessage(error, getT().postMenu.failed));
      }
    },
    [ensureSession],
  );

  const mute = useCallback(
    async (post: PostDto) => {
      if (!(await ensureSession())) return;
      const creator = post.author.wallet;
      toggle("mutedCreators", creator, true);
      try {
        await api.mute(creator, true);
        toast.success(getT().postMenu.muted(handleOf(post.author)), {
          action: {
            label: getT().postMenu.undo,
            onClick: () => {
              toggle("mutedCreators", creator, false);
              void api.mute(creator, false).catch(() => undefined);
            },
          },
        });
      } catch (error) {
        toggle("mutedCreators", creator, false);
        toast.error(apiErrorMessage(error, getT().postMenu.failed));
      }
    },
    [ensureSession],
  );

  const report = useCallback(
    async (post: PostDto, reason: ReportReason, note: string): Promise<boolean> => {
      if (!(await ensureSession())) return false;
      try {
        await api.report(post.address, reason, note.trim() || undefined);
        toast.success(getT().postMenu.reported);
        return true;
      } catch (error) {
        toast.error(apiErrorMessage(error, getT().postMenu.failed));
        return false;
      }
    },
    [ensureSession],
  );

  return { save, hide, mute, report };
}
