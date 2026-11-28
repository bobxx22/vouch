"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Camera } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { useStreamer } from "@/lib/client/streamer";
import { api } from "@/lib/client/api";
import { describeError } from "@/lib/client/errors";
import { useEnsureSession, useResetOnOpen } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { uploadMedia } from "@/lib/client/media";
import type { ProfileDto } from "@/lib/shared/types";

type Props = {
  profile: ProfileDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Turns "example.com/me" into a full URL; returns `null` for things that are not links. */
function normalizeLink(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.hostname.includes(".") ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Edits the off-chain part of a profile: name, bio, picture and links. The username lives
 * on-chain and is not editable here.
 */
export function EditProfileSheet({ profile, open, onOpenChange }: Props) {
  const ensureSession = useEnsureSession();
  const queryClient = useQueryClient();
  const t = useT();
  const streamer = useStreamer();
  const fileInput = useRef<HTMLInputElement>(null);

  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [links, setLinks] = useState("");
  const [avatar, setAvatar] = useState<{ key: string; url: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  // Only when the sheet opens: typing must not be reset by background refetches.
  useResetOnOpen(open, () => {
    setDisplayName(profile.displayName ?? "");
    setBio(profile.bio ?? "");
    setLinks(profile.links.join("\n"));
    setAvatar(null);
    setLinkError(null);
  });

  const pickAvatar = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error(t.editProfile.pickPicture);
      return;
    }
    setUploading(true);
    try {
      if (!(await ensureSession())) return;
      const uploaded = await uploadMedia(file, "public");
      if (uploaded.url) setAvatar({ key: uploaded.key, url: uploaded.url });
    } catch (error) {
      toast.error(t.editProfile.uploadFailed, { description: describeError(error) });
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    const parsed = links
      .split(/\s+/)
      .filter(Boolean)
      .map((link) => ({ raw: link, url: normalizeLink(link) }));
    const broken = parsed.find((link) => !link.url);
    if (broken) return setLinkError(t.editProfile.notALink(broken.raw));
    if (parsed.length > 4) return setLinkError(t.editProfile.tooManyLinks);
    setLinkError(null);

    setSaving(true);
    try {
      if (!(await ensureSession())) return;
      await api.saveProfile({
        displayName: displayName.trim() || null,
        bio: bio.trim() || null,
        links: parsed.map((link) => link.url!),
        ...(avatar ? { avatarKey: avatar.key } : {}),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["profile"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({ queryKey: ["feed"] }),
      ]);
      toast.success(t.editProfile.saved);
      onOpenChange(false);
    } catch (error) {
      toast.error(t.editProfile.saveFailed, { description: describeError(error) });
    } finally {
      setSaving(false);
    }
  };

  // Streamer mode: the form would show the real name, bio and links.
  if (streamer) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange} title={t.editProfile.title}>
        <p className="text-[15px] leading-relaxed text-muted">{t.streamer.editHidden}</p>
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t.editProfile.title}
      footer={
        <Button full size="lg" loading={saving} disabled={uploading} onClick={save}>
          {t.editProfile.save}
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-4">
          <Avatar author={{ ...profile, avatarUrl: avatar?.url ?? profile.avatarUrl }} size={72} />
          <div>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(event) => {
                void pickAvatar(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <Button
              variant="secondary"
              size="sm"
              loading={uploading}
              icon={<Camera className="size-4" aria-hidden />}
              onClick={() => fileInput.current?.click()}
            >
              {t.editProfile.changePicture}
            </Button>
            <p className="mt-2 text-[12px] text-faint">{t.editProfile.pictureHint}</p>
          </div>
        </div>

        <Field label={t.editProfile.name} htmlFor="profile-name">
          <input
            id="profile-name"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            maxLength={40}
            autoComplete="off"
            enterKeyHint="next"
            placeholder={profile.username ? `@${profile.username}` : t.editProfile.namePlaceholder}
            className={inputClass}
          />
        </Field>

        <Field label={t.editProfile.bio} htmlFor="profile-bio" hint={`${bio.length}/240`}>
          <textarea
            id="profile-bio"
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            maxLength={240}
            rows={3}
            placeholder={t.editProfile.bioPlaceholder}
            className={inputClass}
          />
        </Field>

        <Field
          label={t.editProfile.links}
          htmlFor="profile-links"
          hint={t.editProfile.linksHint}
          error={linkError}
        >
          <textarea
            id="profile-links"
            value={links}
            onChange={(event) => setLinks(event.target.value)}
            rows={3}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder={"twitch.tv/you\nx.com/you"}
            className={inputClass}
          />
        </Field>
      </div>
    </Sheet>
  );
}
