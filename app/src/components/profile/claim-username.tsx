"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { api, ApiClientError } from "@/lib/client/api";
import { useEnsureSession, useTx } from "@/lib/client/hooks";
import { createProfile } from "@/lib/solana/actions";

const PATTERN = /^[a-z0-9_]{3,20}$/;

type Availability = "idle" | "checking" | "free" | "taken";

/**
 * Creates the on-chain profile. The username is reserved by a program-derived account, so it
 * is unique without any server deciding who owns it.
 */
export function ClaimUsername({ onDone }: { onDone?: (username: string) => void }) {
  const [username, setUsername] = useState("");
  // Result of the latest lookup, remembered together with the name it was for.
  const [checked, setChecked] = useState<{ name: string; result: Availability } | null>(null);
  const tx = useTx();
  const ensureSession = useEnsureSession();
  const queryClient = useQueryClient();

  const valid = PATTERN.test(username);
  const availability: Availability = !valid
    ? "idle"
    : checked?.name === username
      ? checked.result
      : "checking";

  // Look the name up (debounced) so that "taken" shows before the wallet prompt.
  useEffect(() => {
    if (!valid) return;
    const timer = setTimeout(async () => {
      let result: Availability;
      try {
        await api.profile(username);
        result = "taken";
      } catch (error) {
        result = error instanceof ApiClientError && error.status === 404 ? "free" : "idle";
      }
      setChecked({ name: username, result });
    }, 350);
    return () => clearTimeout(timer);
  }, [username, valid]);

  const submit = async () => {
    if (!valid || availability === "taken") return;
    const signature = await tx.send((signer) => createProfile(signer, username), {
      pending: `Claiming @${username}…`,
      success: `@${username} is yours`,
      invalidate: [["me"], ["profile"]],
    });
    if (!signature) return;
    // Copy the new username into the app's profile table (needs a session).
    if (await ensureSession()) {
      await api.saveProfile({}).catch(() => undefined);
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    }
    onDone?.(username);
  };

  const hint =
    username.length === 0
      ? "3 to 20 characters: a-z, 0-9 and underscore."
      : !valid
        ? "Use 3 to 20 characters: a-z, 0-9 and underscore."
        : availability === "taken"
          ? "That name is taken. Try another one."
          : availability === "free"
            ? "Available."
            : "Checking…";

  return (
    <form
      className="max-w-md"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <label htmlFor="username" className="mb-2 block text-[13px] font-semibold">
        Username
      </label>
      <div className="flex items-center border border-line-strong bg-bg focus-within:border-white">
        <span className="pl-4 text-xl text-muted" aria-hidden>
          @
        </span>
        <input
          id="username"
          value={username}
          onChange={(event) => setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
          maxLength={20}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="done"
          placeholder="yourname"
          className="w-full min-w-0 bg-transparent px-1.5 py-3 text-xl outline-none placeholder:text-faint"
          aria-describedby="username-hint"
        />
      </div>
      <p
        id="username-hint"
        className={
          availability === "taken" || (username.length > 0 && !valid)
            ? "mt-2 text-[13px] text-danger"
            : availability === "free"
              ? "mt-2 text-[13px] text-green"
              : "mt-2 text-[13px] text-muted"
        }
        role="status"
      >
        {hint}
      </p>
      <Button
        type="submit"
        className="mt-5"
        loading={tx.pending}
        disabled={!valid || availability === "taken" || availability === "checking"}
      >
        Claim username
      </Button>
      <p className="mt-3 text-[12px] leading-snug text-faint">
        One transaction. It creates your on-chain profile and locks about 0.0023 SOL of rent for it.
      </p>
    </form>
  );
}
