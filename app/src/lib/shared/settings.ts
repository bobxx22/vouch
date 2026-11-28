/**
 * The sections of the settings page, in the order the navigation lists them. Each one is its
 * own address (`/settings/<id>`), prerendered from this list; an id that is not here is a 404.
 *
 * Only sections that work end to end are listed. A section joins the list in the same change
 * that builds it.
 */
export const SETTINGS_SECTIONS = [
  "account",
  "notifications",
  "privacy",
  "preferences",
  "activity",
  "data",
  "help",
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number];

export function isSettingsSection(value: string): value is SettingsSectionId {
  return (SETTINGS_SECTIONS as readonly string[]).includes(value);
}

/** The section shown next to the navigation on wide screens when the address is `/settings`. */
export const DEFAULT_SETTINGS_SECTION: SettingsSectionId = "account";
