/**
 * Backgrounds for text stories. A story stores the key; the palette stays in the app's
 * visual language (the gradient is deliberately not on this list).
 */
export const STORY_BACKGROUNDS = {
  purple: { label: "Purple", background: "#9945ff", color: "#ffffff" },
  green: { label: "Green", background: "#14f195", color: "#040407" },
  magenta: { label: "Magenta", background: "#dc1fff", color: "#040407" },
  ink: { label: "Black", background: "#13131a", color: "#ffffff" },
  white: { label: "White", background: "#ffffff", color: "#040407" },
} as const;

export type StoryBackgroundKey = keyof typeof STORY_BACKGROUNDS;

export function storyBackground(key: string | null | undefined) {
  return STORY_BACKGROUNDS[(key ?? "") as StoryBackgroundKey] ?? STORY_BACKGROUNDS.purple;
}
