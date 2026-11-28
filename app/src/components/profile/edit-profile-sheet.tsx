"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Camera } from "lucide-react";
import { type ReactNode, useCallback, useId, useRef, useState } from "react";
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

export type ProfileEditor = {
  /** The form's fields: picture, name, bio, links. */
  fields: ReactNode;
  /** Saves; resolves to `true` when the profile was stored. */
  save: () => Promise<boolean>;
  saving: boolean;
  uploading: boolean;
  /** Puts the saved values back into the fields. */
  reset: () => void;
};

/**
 * The off-chain part of a profile as a form: name, bio, picture and links. The username lives
 * on-chain and is not editable here. Used by the profile page's sheet and by Settings.
 */
export function useProfileEditor(profile: ProfileDto): ProfileEditor {
  const ensureSession = useEnsureSession();
  const queryClient = useQueryClient();
  const t = useT();
  const fileInput = useRef<HTMLInputElement>(null);
  const ids = useId();

  const [displayName, setDisplayName] = useState(profile.displayName ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [links, setLinks] = useState(profile.links.join("\n"));
  const [avatar, setAvatar] = useState<{ key: string; url: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  const reset = useCallback(() => {
    setDisplayName(profile.displayName ?? "");
    setBio(profile.bio ?? "");
    setLinks(profile.links.join("\n"));
    setAvatar(null);
    setLinkError(null);
  }, [profile.displayName, profile.bio, profile.links]);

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

  const save = async (): Promise<boolean> => {
    const parsed = links
      .split(/\s+/)
      .filter(Boolean)
      .map((link) => ({ raw: link, url: normalizeLink(link) }));
    const broken = parsed.find((link) => !link.url);
    if (broken) {
      setLinkError(t.editProfile.notALink(broken.raw));
      return false;
    }
    if (parsed.length > 4) {
      setLinkError(t.editProfile.tooManyLinks);
      return false;
    }
    setLinkError(null);

    setSaving(true);
    try {
      if (!(await ensureSession())) return false;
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
      return true;
    } catch (error) {
      toast.error(t.editProfile.saveFailed, { description: describeError(error) });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const fields = (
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

      <Field label={t.editProfile.name} htmlFor={`${ids}-name`}>
        <input
          id={`${ids}-name`}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          maxLength={40}
          autoComplete="off"
          enterKeyHint="next"
          placeholder={profile.username ? `@${profile.username}` : t.editProfile.namePlaceholder}
          className={inputClass}
        />
      </Field>

      <Field label={t.editProfile.bio} htmlFor={`${ids}-bio`} hint={`${bio.length}/240`}>
        <textarea
          id={`${ids}-bio`}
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
        htmlFor={`${ids}-links`}
        hint={t.editProfile.linksHint}
        error={linkError}
      >
        <textarea
          id={`${ids}-links`}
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
  );

  return { fields, save, saving, uploading, reset };
}

/** The profile form in a sheet, opened from the profile page. */
export function EditProfileSheet({ profile, open, onOpenChange }: Props) {
  const t = useT();
  const streamer = useStreamer();
  const editor = useProfileEditor(profile);

  // Only when the sheet opens: typing must not be reset by background refetches.
  useResetOnOpen(open, editor.reset);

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
        <Button
          full
          size="lg"
          loading={editor.saving}
          disabled={editor.uploading}
          onClick={() => void editor.save().then((saved) => saved && onOpenChange(false))}
        >
          {t.editProfile.save}
        </Button>
      }
    >
      {editor.fields}
    </Sheet>
  );
}
