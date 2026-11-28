import { Bell, Database, EyeOff, History, LifeBuoy, SlidersHorizontal, UserRound } from "lucide-react";
import type { ReactNode } from "react";

import type { Dictionary } from "@/lib/i18n";
import { normalizeSearch } from "@/lib/shared/search";
import { SETTINGS_SECTIONS, type SettingsSectionId } from "@/lib/shared/settings";

/** The icon of each section, the same in the navigation and in the list on phones. */
export const SECTION_ICONS: Record<SettingsSectionId, (className: string) => ReactNode> = {
  account: (className) => <UserRound className={className} aria-hidden />,
  notifications: (className) => <Bell className={className} aria-hidden />,
  privacy: (className) => <EyeOff className={className} aria-hidden />,
  preferences: (className) => <SlidersHorizontal className={className} aria-hidden />,
  activity: (className) => <History className={className} aria-hidden />,
  data: (className) => <Database className={className} aria-hidden />,
  help: (className) => <LifeBuoy className={className} aria-hidden />,
};

/** One entry of the settings search: a setting, the section it lives in, its anchor there. */
export type SettingEntry = {
  section: SettingsSectionId;
  /** Element id inside the section; empty for the section itself. */
  anchor: string;
  label: string;
  /** Other words people may type for it. */
  keywords: string;
};

/**
 * Everything the search can find, in the language on screen. Built from the same dictionary
 * the sections render, so a result always reads like the row it leads to.
 */
export function settingsIndex(t: Dictionary): SettingEntry[] {
  const n = t.settingsNav;
  const s = t.settings;
  const entries: SettingEntry[] = [
    { section: "account", anchor: "profile", label: n.profile, keywords: `${t.editProfile.name} ${t.editProfile.bio} ${t.editProfile.links} ${t.editProfile.changePicture} avatar` },
    { section: "account", anchor: "wallet", label: n.wallet, keywords: `${s.viewOnExplorer} address` },
    { section: "account", anchor: "session", label: n.session, keywords: `${s.signOut} ${t.common.signIn} logout` },
    { section: "account", anchor: "disconnect", label: n.disconnect, keywords: t.wallet.disconnect },
    { section: "notifications", anchor: "inbox", label: t.notifications.inbox, keywords: `${t.notifications.markAllRead} alerts` },
    { section: "notifications", anchor: "kinds", label: t.notifications.switches, keywords: Object.values(t.notifications.kinds).map((kind) => kind.label).join(" ") },
    { section: "privacy", anchor: "streamer", label: n.streamer, keywords: `${t.streamer.section} stream obs twitch` },
    { section: "privacy", anchor: "blocked", label: n.blocked, keywords: `${t.blocking.unblockShort} block ban` },
    { section: "preferences", anchor: "language", label: n.language, keywords: "english русский locale" },
    { section: "preferences", anchor: "theme", label: n.theme, keywords: `${s.dark} ${s.dimmed} dark` },
    { section: "preferences", anchor: "motion", label: n.motion, keywords: "animation motion" },
    { section: "preferences", anchor: "feed", label: n.feed, keywords: `${s.list} ${s.compact} ${s.grid} cards` },
    { section: "preferences", anchor: "sound", label: n.sound, keywords: `${s.sound} audio` },
    { section: "data", anchor: "download", label: n.download, keywords: "export json" },
    { section: "data", anchor: "delete", label: n.delete, keywords: "erase remove gdpr" },
    { section: "data", anchor: "close", label: n.close, keywords: `${t.closeAccount.reopen} account` },
    { section: "activity", anchor: "payments", label: n.payments, keywords: `${t.activity.kinds.contribution} ${t.activity.kinds.tip} ${t.activity.kinds.refund} history transactions` },
    { section: "activity", anchor: "comments", label: n.comments, keywords: "comment" },
    { section: "activity", anchor: "likes", label: n.likes, keywords: "like" },
    { section: "activity", anchor: "following", label: n.following, keywords: `${t.activity.unfollow} follow` },
    { section: "activity", anchor: "stories", label: n.stories, keywords: "story" },
    { section: "help", anchor: "faq", label: n.faq, keywords: `faq ${t.help.faqItems.map((item) => item.q).join(" ")}` },
    { section: "help", anchor: "whats-new", label: n.whatsNew, keywords: "changelog news" },
    { section: "help", anchor: "support", label: n.support, keywords: "github issue bug help" },
    { section: "help", anchor: "terms", label: n.terms, keywords: "terms legal" },
    { section: "help", anchor: "privacy-policy", label: n.privacyPolicy, keywords: "privacy policy gdpr" },
    { section: "help", anchor: "about", label: n.about, keywords: `${t.help.program} ${t.help.mint} mit license open source` },
  ];
  // Every section is a result of its own, found by its title and its hint.
  for (const section of SETTINGS_SECTIONS) {
    entries.push({
      section,
      anchor: "",
      label: n.sections[section].title,
      keywords: n.sections[section].hint,
    });
  }
  return entries.filter((entry) => SETTINGS_SECTIONS.includes(entry.section));
}

/** Entries whose label or keywords contain every word of the query, the closest first. */
export function searchSettings(entries: SettingEntry[], query: string): SettingEntry[] {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const scored: { entry: SettingEntry; score: number }[] = [];
  for (const entry of entries) {
    const label = normalizeSearch(entry.label);
    const haystack = `${label} ${normalizeSearch(entry.keywords)}`;
    if (!words.every((word) => haystack.includes(word))) continue;
    const first = words[0]!;
    const score = label.startsWith(first) ? 0 : label.includes(first) ? 1 : 2;
    scored.push({ entry, score });
  }
  return scored.sort((a, b) => a.score - b.score).slice(0, 12).map((item) => item.entry);
}
