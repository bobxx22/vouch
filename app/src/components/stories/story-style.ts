/**
 * Backgrounds of the text stories made before the story editor existed (a story stores the
 * key), still shown by the story player. New stories made from words alone are baked onto a
 * gradient instead (see lib/shared/story-overlay.ts).
 */
export const STORY_BACKGROUNDS = {
  purple: { background: "#9945ff", color: "#ffffff" },
  green: { background: "#14f195", color: "#040407" },
  magenta: { background: "#dc1fff", color: "#040407" },
  ink: { background: "#13131a", color: "#ffffff" },
  white: { background: "#ffffff", color: "#040407" },
} as const;

export type StoryBackgroundKey = keyof typeof STORY_BACKGROUNDS;

export function storyBackground(key: string | null | undefined) {
  return STORY_BACKGROUNDS[(key ?? "") as StoryBackgroundKey] ?? STORY_BACKGROUNDS.purple;
}
