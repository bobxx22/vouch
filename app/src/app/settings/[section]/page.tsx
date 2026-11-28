import { notFound } from "next/navigation";

import { SettingsSectionView } from "@/components/settings/section-view";
import { isSettingsSection, SETTINGS_SECTIONS } from "@/lib/shared/settings";

/** Every section is prerendered; anything else under `/settings/` is a 404. */
export function generateStaticParams() {
  return SETTINGS_SECTIONS.map((section) => ({ section }));
}

/**
 * The section is read from the address before anything renders, so an unknown one can answer
 * with a real 404. Every known section is prerendered, so waiting for it costs nothing.
 */
export const instant = false;

export default async function SettingsSectionPage({ params }: PageProps<"/settings/[section]">) {
  const { section } = await params;
  if (!isSettingsSection(section)) notFound();
  return <SettingsSectionView id={section} />;
}
