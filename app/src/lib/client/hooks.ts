"use client";

import {
  type Address,
  address,
  getBase58Decoder,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";
import {
  useConnectedWallet,
  useDisconnect,
  useWallets,
  useWalletStatus,
} from "@solana/kit-plugin-wallet/react";
import { useClient } from "@solana/react";
import { type QueryKey, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { useUi } from "@/app/providers";
import { UNREAD_POLL_MS } from "@/lib/shared/notifications";
import { buildSignInMessage } from "@/lib/shared/siws";
import { explorerTxUrl } from "@/lib/solana/deployment";
import { usdcAta } from "@/lib/solana/pdas";
import { sendAndConfirm } from "@/lib/solana/send";

import { api } from "./api";
import { describeError } from "./errors";
import { getT } from "./i18n";
import type { AppClient } from "./solana";
import { isStreamer } from "./streamer";

export function useApp(): AppClient {
  return useClient<AppClient>();
}

// ---------------------------------------------------------------------------
// Wallet
// ---------------------------------------------------------------------------

export function useWallet() {
  const client = useApp();
  const connected = useConnectedWallet(client);
  const status = useWalletStatus(client);
  const wallets = useWallets(client);
  // The server always renders "no wallet yet". Hold the same answer for the first client
  // render so that hydration matches, then show what the browser actually knows.
  const mounted = useMounted();
  return {
    client,
    /** Address of the connected account, if any. */
    address: mounted && connected ? address(connected.account.address) : undefined,
    signer: (mounted && connected?.signer) || undefined,
    walletName: connected?.wallet.name,
    walletIcon: connected?.wallet.icon,
    status,
    /** False while the wallet plugin is still discovering wallets or reconnecting. */
    ready: mounted && status !== "pending" && status !== "reconnecting",
    wallets,
  };
}

// ---------------------------------------------------------------------------
// Session (Sign-In With Solana)
// ---------------------------------------------------------------------------

export function useSession() {
  const query = useQuery({
    queryKey: ["session"],
    queryFn: api.session,
    staleTime: 60_000,
  });
  return { wallet: query.data?.wallet ?? null, isLoading: query.isLoading };
}

/**
 * Returns a function that makes sure the server session belongs to the connected wallet,
 * asking the wallet to sign the sign-in message when it does not. Resolves to `false` when
 * there is no wallet or the user declines.
 */
export function useEnsureSession() {
  const { client, address: wallet } = useWallet();
  const { openWallet } = useUi();
  const queryClient = useQueryClient();

  return useCallback(async (): Promise<boolean> => {
    if (!wallet) {
      openWallet();
      return false;
    }
    const current = await queryClient.fetchQuery({
      queryKey: ["session"],
      queryFn: api.session,
      staleTime: 60_000,
    });
    if (current.wallet === wallet) return true;

    try {
      const challenge = await api.challenge();
      const message = buildSignInMessage({ ...challenge, address: wallet });
      const signature = await client.wallet.signMessage(new TextEncoder().encode(message));
      await api.verify(wallet, getBase58Decoder().decode(signature));
      queryClient.setQueryData(["session"], { wallet });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      return true;
    } catch (error) {
      toast.error(getT().tx.signInFailed, { description: describeError(error) });
      return false;
    }
  }, [client, wallet, openWallet, queryClient]);
}

/**
 * Ends the server session and forgets what the server only showed to that session. The wallet
 * stays connected: payments still work, and signing in again takes one signature.
 */
export function useSignOut() {
  const queryClient = useQueryClient();
  return useCallback(async (): Promise<void> => {
    await api.signOut().catch(() => undefined);
    queryClient.setQueryData(["session"], { wallet: null });
    queryClient.removeQueries({ queryKey: ["me"] });
    for (const key of ["stories", "story-tray", "feed"]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  }, [queryClient]);
}

/** Disconnects the wallet from this site and ends its session. */
export function useDisconnectWallet() {
  const { client } = useWallet();
  const { dispatchAsync: disconnect } = useDisconnect(client);
  const signOut = useSignOut();
  return useCallback(async (): Promise<void> => {
    try {
      await disconnect();
    } finally {
      await signOut();
    }
  }, [disconnect, signOut]);
}

/**
 * A session belongs to one wallet. When the person switches to another account, the old
 * session is ended right away, so the server never answers for a wallet that is no longer
 * the one in use (that matters for supporter-only stories). Mount once, near the root.
 */
export function useSessionGuard() {
  const { address: connected } = useWallet();
  const { wallet: sessionWallet } = useSession();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!connected || !sessionWallet || connected === sessionWallet) return;
    let cancelled = false;
    void api
      .signOut()
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return;
        queryClient.setQueryData(["session"], { wallet: null });
        for (const key of ["me", "stories", "story-tray", "feed", "profile"]) {
          void queryClient.invalidateQueries({ queryKey: [key] });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [connected, sessionWallet, queryClient]);
}

/**
 * The signed-in wallet's profile and follow list. Only active while the session belongs to
 * the wallet that is connected right now (after an account switch the old session is ignored
 * until the new account signs in).
 */
export function useMe() {
  const { wallet } = useSession();
  const { address: connected } = useWallet();
  return useQuery({
    queryKey: ["me", wallet],
    queryFn: api.me,
    enabled: Boolean(wallet) && wallet === connected,
    staleTime: 15_000,
  });
}

/**
 * Unread notifications of the signed-in wallet, polled while the app is open. Zero (and no
 * request) without a session for the connected wallet.
 */
export function useUnreadCount(): number {
  const { wallet } = useSession();
  const { address: connected } = useWallet();
  const query = useQuery({
    queryKey: ["notifications", "count", wallet],
    queryFn: api.unreadCount,
    enabled: Boolean(wallet) && wallet === connected,
    refetchInterval: UNREAD_POLL_MS,
    staleTime: 10_000,
  });
  return query.data?.unread ?? 0;
}

/** Public profile of the connected wallet (on-chain username and counters). No session needed. */
export function useMyProfile() {
  const { address: connected } = useWallet();
  return useQuery({
    queryKey: ["profile", connected],
    queryFn: () => api.profile(connected!),
    enabled: Boolean(connected),
    staleTime: 10_000,
    retry: false,
    select: (data) => data.profile,
  });
}

// ---------------------------------------------------------------------------
// Balances
// ---------------------------------------------------------------------------

export function useBalances(owner: Address | undefined) {
  const client = useApp();
  return useQuery({
    queryKey: ["balances", owner],
    enabled: Boolean(owner),
    refetchInterval: 20_000,
    queryFn: async () => {
      const ata = await usdcAta(owner!);
      const [sol, token] = await Promise.all([
        client.rpc.getBalance(owner!, { commitment: "confirmed" }).send(),
        client.rpc
          .getTokenAccountBalance(ata, { commitment: "confirmed" })
          .send()
          .then((result) => BigInt(result.value.amount))
          // No token account yet means a balance of zero.
          .catch(() => 0n),
      ]);
      return { sol: sol.value as bigint, usdc: token };
    },
  });
}

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------

export type TxOptions = {
  /** Shown while the wallet prompt is open and the transaction is in flight. */
  pending: string;
  /** Shown once the transaction is confirmed. */
  success: string;
  /** Extra line under the success title. */
  successDescription?: string;
  /** Query keys to refresh after confirmation. */
  invalidate?: QueryKey[];
};

/**
 * Sends a transaction with consistent feedback: one toast that moves from "confirm in your
 * wallet" to "confirmed" (with an Explorer link) or to a plain-language error.
 * Resolves to the signature, or `null` when nothing was sent.
 */
export function useTx() {
  const { client, signer } = useWallet();
  const { openWallet } = useUi();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);

  const send = useCallback(
    async (
      build: (signer: TransactionSigner) => Promise<Instruction[]>,
      options: TxOptions,
    ): Promise<string | null> => {
      if (!signer) {
        openWallet();
        return null;
      }
      setPending(true);
      const id = toast.loading(options.pending, {
        description: getT().tx.confirmInWallet,
      });
      try {
        const instructions = await build(signer);
        // Signed by the wallet, then sent and confirmed through the app's own RPC route.
        const result = await sendAndConfirm(client, instructions);
        const signature = result.context.signature;
        // The people this transaction concerns hear about it. The server reads the
        // transaction from the chain itself; a failed report only costs a notification.
        void api.reportTx(signature).catch(() => undefined);
        toast.success(options.success, {
          id,
          description: options.successDescription ?? getT().common.confirmed,
          // In streamer mode the signature would lead straight to the account.
          action: isStreamer()
            ? undefined
            : {
                label: getT().common.explorer,
                onClick: () => window.open(explorerTxUrl(signature), "_blank", "noopener"),
              },
          duration: 6_000,
        });
        // Balances always change; the server caches chain reads for a moment, so refresh
        // once now and once after its cache has turned over.
        const keys: QueryKey[] = [["balances"], ["onboarding"], ["live"], ...(options.invalidate ?? [])];
        const refresh = () =>
          keys.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }));
        refresh();
        setTimeout(refresh, 3_500);
        return signature;
      } catch (error) {
        // The toast carries the plain-language version; the console keeps the raw error.
        console.error("[tx] failed", error);
        toast.error(getT().tx.notSent, { id, description: describeError(error) });
        return null;
      } finally {
        setPending(false);
      }
    },
    [client, signer, openWallet, queryClient],
  );

  return { send, pending };
}

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

const clockListeners = new Set<() => void>();
let clockTimer: ReturnType<typeof setInterval> | undefined;
let clockNow = Math.floor(Date.now() / 1000);

function subscribeClock(listener: () => void) {
  clockListeners.add(listener);
  clockTimer ??= setInterval(() => {
    clockNow = Math.floor(Date.now() / 1000);
    clockListeners.forEach((notify) => notify());
  }, 1000);
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0 && clockTimer) {
      clearInterval(clockTimer);
      clockTimer = undefined;
    }
  };
}

/** Current Unix time in seconds, ticking once a second. One shared timer for the whole app. */
export function useNow(): number {
  return useSyncExternalStore(
    subscribeClock,
    () => clockNow,
    // The server render and the first client render must agree; the first tick corrects it.
    () => 0,
  );
}

const subscribeNever = () => () => {};

/**
 * True in the browser after hydration, false on the server and during the hydrating render:
 * for UI that depends on browser-only state.
 */
export function useMounted(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}

/**
 * Whether a media query matches, kept up to date. `false` on the server and during the
 * hydrating render, so the first frame is the phone layout and wide screens adjust after it.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** `window.location.origin`, or an empty string until the page has hydrated. */
export function useOrigin(): string {
  return useSyncExternalStore(
    subscribeNever,
    () => window.location.origin,
    () => "",
  );
}

/**
 * Runs `reset` when `open` turns true, so the form inside a sheet starts clean every time.
 * The state is adjusted during render rather than in an effect: the first frame of the open
 * sheet is already the reset one.
 */
export function useResetOnOpen(open: boolean, reset: () => void): void {
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) reset();
  }
}
