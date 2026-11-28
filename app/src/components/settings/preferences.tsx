"use client";

import { toast } from "sonner";

import { Segmented } from "@/components/ui/segmented";
import { describeError } from "@/lib/client/errors";
import { setLocale, useT } from "@/lib/client/i18n";
import { setPref, usePrefs } from "@/lib/client/prefs";
import { wheelSound } from "@/lib/client/sound";
import { type Locale, LOCALE_NAMES, LOCALES } from "@/lib/i18n";

import { SettingsGroup, SettingsHeader, SettingsRow } from "./rows";

/** Languages are listed under their own names, whatever language is on screen. */
const LANGUAGE_OPTIONS = LOCALES.map((value) => ({ value, label: LOCALE_NAMES[value] }));

/** How the app looks and sounds in this browser. Nothing here reaches the server. */
export function PreferencesSettings() {
  const prefs = usePrefs();
  const t = useT();
  const s = t.settings;
  const section = t.settingsNav.sections.preferences;

  const changeLanguage = (locale: Locale) => {
    setLocale(locale).catch((error: unknown) => {
      toast.error(s.languageFailed, { description: describeError(error) });
    });
  };

  return (
    <div>
      <SettingsHeader title={section.title} description={section.description} />

      <SettingsGroup title={s.appearance}>
        <SettingsRow id="language" label={s.language} hint={s.languageHint}>
          <Segmented
            label={s.language}
            value={prefs.locale}
            options={LANGUAGE_OPTIONS}
            onChange={changeLanguage}
          />
        </SettingsRow>
        <SettingsRow id="theme" label={s.theme} hint={s.themeHint}>
          <Segmented
            label={s.theme}
            value={prefs.theme}
            options={[
              { value: "dark", label: s.dark },
              { value: "dimmed", label: s.dimmed },
            ]}
            onChange={(value) => setPref("theme", value)}
          />
        </SettingsRow>
        <SettingsRow id="motion" label={s.motion} hint={s.motionHint}>
          <Segmented
            label={s.motion}
            value={prefs.motion}
            options={[
              { value: "system", label: s.system },
              { value: "reduce", label: s.on },
              { value: "full", label: s.off },
            ]}
            onChange={(value) => setPref("motion", value)}
          />
        </SettingsRow>
        <SettingsRow id="feed" label={s.feed} hint={s.feedHint}>
          <Segmented
            label={s.feed}
            value={prefs.feedView}
            options={[
              { value: "list", label: s.list },
              { value: "compact", label: s.compact },
              { value: "grid", label: s.grid },
            ]}
            onChange={(value) => setPref("feedView", value)}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title={s.sound}>
        <SettingsRow id="sound" label={s.wheelSound} hint={s.wheelSoundHint}>
          <Segmented
            label={s.wheelSound}
            value={prefs.sound}
            options={[
              { value: "on", label: s.on },
              { value: "off", label: s.off },
            ]}
            onChange={(value) => {
              setPref("sound", value);
              // Switching it on is a click, which is what lets the browser start audio.
              if (value === "on") wheelSound.unlock();
            }}
          />
        </SettingsRow>
      </SettingsGroup>
    </div>
  );
}
