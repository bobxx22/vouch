/**
 * Backgrounds for text stories. A story stores the key; the palette stays in the app's
 * visual language (the gradient is deliberately not on this list). Their names, for screen
 * readers, are in the dictionaries (`composer.backgrounds`).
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
