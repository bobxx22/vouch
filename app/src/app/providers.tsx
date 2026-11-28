"use client";

import { ClientProvider } from "@solana/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { Toaster } from "sonner";

import { DataToggle } from "@/components/dev/data-toggle";
import { SettingsSheet } from "@/components/settings/settings-sheet";
import { StreamerSync } from "@/components/shell/streamer";
import { WalletSheet } from "@/components/wallet/wallet-sheet";
import { registerDemoWallet } from "@/lib/client/demo-wallet";
import { useSessionGuard } from "@/lib/client/hooks";
import { useLocaleSync } from "@/lib/client/i18n";
import { createAppClient } from "@/lib/client/solana";
import { CHAIN } from "@/lib/solana/deployment";

type Ui = {
  /** Opens the wallet picker (or the account panel when a wallet is connected). */
  openWallet: () => void;
  /** Opens the settings panel. */
  openSettings: () => void;
};

const UiContext = createContext<Ui>({ openWallet: () => {}, openSettings: () => {} });

export function useUi(): Ui {
  return useContext(UiContext);
}

/**
 * Registers Mobile Wallet Adapter as a Wallet Standard wallet. On Android (and Solana Mobile
 * devices such as Seeker) this makes the installed wallet apps show up in the wallet picker.
 * It is a no-op in browsers that cannot reach a mobile wallet.
 */
async function registerMobileWallets(): Promise<void> {
  const {
    createDefaultAuthorizationCache,
    createDefaultChainSelector,
    createDefaultWalletNotFoundHandler,
    registerMwa,
  } = await import("@solana-mobile/wallet-standard-mobile");
  registerMwa({
    appIdentity: {
      name: "Vouch",
      uri: window.location.origin,
      icon: "/icon-192.png",
    },
    authorizationCache: createDefaultAuthorizationCache(),
    chains: [CHAIN],
    chainSelector: createDefaultChainSelector(),
    onWalletNotFound: createDefaultWalletNotFoundHandler(),
  });
}

/** Keeps the server session in step with the connected wallet. Renders nothing. */
function SessionGuard() {
  useSessionGuard();
  return null;
}

/** Switches to the saved language once the app has hydrated. Renders nothing. */
function LocaleSync() {
  useLocaleSync();
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    // The built-in demo wallet registers before the client starts discovering wallets.
    if (process.env.NEXT_PUBLIC_DEMO_WALLET !== "off") registerDemoWallet();
    return createAppClient();
  });
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 4_000, retry: 1, refetchOnWindowFocus: true },
        },
      }),
  );
  const [walletOpen, setWalletOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const ui = useMemo<Ui>(
    () => ({
      openWallet: () => setWalletOpen(true),
      openSettings: () => setSettingsOpen(true),
    }),
    [],
  );

  useEffect(() => {
    registerMobileWallets().catch(() => {
      // Mobile wallets are optional; desktop browsers simply do not get the extra entry.
    });
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ClientProvider client={client}>
        <UiContext.Provider value={ui}>
          <SessionGuard />
          <LocaleSync />
          <StreamerSync />
          {children}
          <WalletSheet open={walletOpen} onOpenChange={setWalletOpen} />
          <SettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} />
          {process.env.NODE_ENV === "production" ? null : <DataToggle />}
          <Toaster
            theme="dark"
            position="top-center"
            offset={{ top: "calc(env(safe-area-inset-top, 0px) + 12px)" }}
            mobileOffset={{ top: "calc(env(safe-area-inset-top, 0px) + 8px)" }}
            toastOptions={{
              classNames: {
                toast:
                  "!bg-elev !border !border-line-strong !text-ink !rounded-xl !shadow-[0_24px_60px_rgb(0_0_0/0.6)] !font-sans",
                title: "!font-medium !text-[15px]",
                description: "!text-muted !text-[13px]",
                actionButton: "!bg-white !text-black !font-medium !rounded-full",
                cancelButton: "!bg-elev-3 !text-ink !rounded-full",
              },
            }}
          />
        </UiContext.Provider>
      </ClientProvider>
    </QueryClientProvider>
  );
}
