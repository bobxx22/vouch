"use client";

import { Segmented } from "@/components/ui/segmented";
import { useT } from "@/lib/client/i18n";
import { usePrefs } from "@/lib/client/prefs";
import { setStreamerMode } from "@/lib/client/streamer";

import { SettingsGroup, SettingsHeader, SettingsRow } from "./rows";

/** Privacy and safety: what the screen shows while streaming. */
export function PrivacySettings() {
  const prefs = usePrefs();
  const t = useT();
  const s = t.settings;
  const section = t.settingsNav.sections.privacy;

  return (
    <div>
      <SettingsHeader title={section.title} description={section.description} />

      <SettingsGroup title={t.streamer.section}>
        <SettingsRow id="streamer" label={t.streamer.setting} hint={t.streamer.settingHint}>
          <Segmented
            label={t.streamer.setting}
            value={prefs.streamer}
            options={[
              { value: "off", label: s.off },
              { value: "on", label: s.on },
            ]}
            onChange={(value) => void setStreamerMode(value === "on")}
          />
        </SettingsRow>
      </SettingsGroup>
    </div>
  );
}
