import { SettingsSectionView } from "@/components/settings/section-view";
import { DEFAULT_SETTINGS_SECTION } from "@/lib/shared/settings";

/**
 * `/settings`: on phones the list of sections (drawn by the layout), on wide screens the list
 * with the first section next to it. The section is hidden by the layout on phones.
 */
export default function SettingsIndexPage() {
  return <SettingsSectionView id={DEFAULT_SETTINGS_SECTION} />;
}
