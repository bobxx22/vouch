"use client";

import type { SettingsSectionId } from "@/lib/shared/settings";

import { AccountSettings } from "./account";
import { ActivitySettings } from "./activity";
import { DataSettings } from "./data";
import { HelpSettings } from "./help";
import { NotificationSettings } from "./notifications";
import { PreferencesSettings } from "./preferences";
import { PrivacySettings } from "./privacy";

/** The content of one settings section (the right-hand side on wide screens). */
export function SettingsSectionView({ id }: { id: SettingsSectionId }) {
  switch (id) {
    case "account":
      return <AccountSettings />;
    case "notifications":
      return <NotificationSettings />;
    case "privacy":
      return <PrivacySettings />;
    case "preferences":
      return <PreferencesSettings />;
    case "activity":
      return <ActivitySettings />;
    case "data":
      return <DataSettings />;
    case "help":
      return <HelpSettings />;
  }
}
