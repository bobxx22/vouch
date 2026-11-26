import type {
  SolanaSignMessageFeature,
  SolanaSignMessageMethod,
  SolanaSignTransactionFeature,
  SolanaSignTransactionMethod,
} from "@solana/wallet-standard-features";
import {
  createKeyPairFromPrivateKeyBytes,
  getAddressEncoder,
  getAddressFromPublicKey,
  getTransactionDecoder,
  getTransactionEncoder,
  partiallySignTransaction,
  signBytes,
} from "@solana/kit";
import type { Wallet, WalletAccount, WalletIcon } from "@wallet-standard/base";
import type {
  StandardConnectFeature,
  StandardDisconnectFeature,
  StandardEventsFeature,
  StandardEventsListeners,
  StandardEventsNames,
} from "@wallet-standard/features";
import { registerWallet } from "@wallet-standard/wallet";

import { CHAIN } from "@/lib/solana/deployment";

/**
 * Demo wallet: a throw-away devnet wallet that lives in this browser.
 *
 * It lets anyone try the app without installing a wallet extension, and it carries three
 * accounts so one person can play creator and supporter (publish a promise with one account,
 * fund and approve it with another). It is registered through the Wallet Standard, so the app
 * treats it exactly like Phantom or Solflare: same connect flow, same signing calls.
 *
 * The keys are generated in the browser and stored in localStorage. That is fine for test
 * tokens on devnet and for nothing else, which is why the wallet only advertises devnet.
 */

const STORAGE_KEY = "vouch.demo-wallet.v1";
const ACCOUNT_COUNT = 3;

/**
 * Development only. With NEXT_PUBLIC_DEMO_WALLET_SEED set, the three accounts are derived
 * from that value instead of being random, so every browser on the developer's machine opens
 * the same accounts (and the seeding script can prepare them). Production builds ignore it:
 * a value that ships in the bundle must never decide a key outside of local development.
 */
const DEV_SEED =
  process.env.NODE_ENV === "production" ? undefined : process.env.NEXT_PUBLIC_DEMO_WALLET_SEED;

/** Seed of demo account `index` for a given development seed. Shared with the scripts. */
export async function deriveDemoSeed(devSeed: string, index: number): Promise<Uint8Array> {
  const input = new TextEncoder().encode(`vouch-demo-wallet:${devSeed}:${index}`);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", input));
}

const ICON: WalletIcon =
  "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+PHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiBmaWxsPSIjMTMxMzFhIi8+PHBhdGggZD0iTTE0IDE2aDEybDEwIDMySDI0TDE0IDE2WiIgZmlsbD0iIzk5NDVmZiIvPjxwYXRoIGQ9Ik00MCAxNmgxMkw0MiA0OEgzMGwxMC0zMloiIGZpbGw9IiMxNGYxOTUiLz48L3N2Zz4=";

type DemoAccount = {
  account: WalletAccount;
  keyPair: CryptoKeyPair;
};

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Loads the stored seeds, creating them on first use. */
async function loadSeeds(): Promise<Uint8Array[]> {
  if (DEV_SEED) {
    return Promise.all(
      Array.from({ length: ACCOUNT_COUNT }, (_, index) => deriveDemoSeed(DEV_SEED, index)),
    );
  }
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as string[] | null;
    if (Array.isArray(stored) && stored.length === ACCOUNT_COUNT) return stored.map(fromHex);
  } catch {
    // Unreadable storage: fall through and create fresh keys.
  }
  const seeds = Array.from({ length: ACCOUNT_COUNT }, () => crypto.getRandomValues(new Uint8Array(32)));
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeds.map(toHex)));
  } catch {
    // Private mode: the wallet still works for this page load.
  }
  return seeds;
}

async function loadAccounts(): Promise<DemoAccount[]> {
  const seeds = await loadSeeds();
  return Promise.all(
    seeds.map(async (seed, index) => {
      const keyPair = await createKeyPairFromPrivateKeyBytes(seed);
      const address = await getAddressFromPublicKey(keyPair.publicKey);
      return {
        keyPair,
        account: {
          address,
          publicKey: new Uint8Array(getAddressEncoder().encode(address)),
          chains: [CHAIN],
          features: ["solana:signTransaction", "solana:signMessage"],
          label: `Demo ${index + 1}`,
        } satisfies WalletAccount,
      };
    }),
  );
}

class DemoWallet implements Wallet {
  readonly version = "1.0.0" as const;
  readonly name = "Demo wallet";
  readonly icon = ICON;
  readonly chains = [CHAIN] as const;

  #accounts: DemoAccount[] = [];
  #connected = false;
  #listeners = new Set<StandardEventsListeners["change"]>();

  get accounts(): readonly WalletAccount[] {
    return this.#connected ? this.#accounts.map((entry) => entry.account) : [];
  }

  get features(): StandardConnectFeature &
    StandardDisconnectFeature &
    StandardEventsFeature &
    SolanaSignTransactionFeature &
    SolanaSignMessageFeature {
    return {
      "standard:connect": {
        version: "1.0.0",
        connect: async () => {
          if (this.#accounts.length === 0) this.#accounts = await loadAccounts();
          this.#connected = true;
          this.#emit();
          return { accounts: this.accounts };
        },
      },
      "standard:disconnect": {
        version: "1.0.0",
        disconnect: async () => {
          this.#connected = false;
          this.#emit();
        },
      },
      "standard:events": {
        version: "1.0.0",
        on: <E extends StandardEventsNames>(event: E, listener: StandardEventsListeners[E]) => {
          if (event !== "change") return () => {};
          this.#listeners.add(listener);
          return () => this.#listeners.delete(listener);
        },
      },
      "solana:signTransaction": {
        version: "1.0.0",
        supportedTransactionVersions: ["legacy", 0],
        signTransaction: this.#signTransaction,
      },
      "solana:signMessage": {
        version: "1.1.0",
        signMessage: this.#signMessage,
      },
    };
  }

  #emit() {
    for (const listener of this.#listeners) listener({ accounts: this.accounts });
  }

  #keysFor(account: WalletAccount): CryptoKeyPair {
    const entry = this.#accounts.find((candidate) => candidate.account.address === account.address);
    if (!entry) throw new Error("Unknown demo account");
    return entry.keyPair;
  }

  #signTransaction: SolanaSignTransactionMethod = async (...inputs) => {
    const decoder = getTransactionDecoder();
    const encoder = getTransactionEncoder();
    return Promise.all(
      inputs.map(async ({ account, transaction }) => {
        const decoded = decoder.decode(transaction);
        const signed = await partiallySignTransaction([this.#keysFor(account)], decoded);
        return { signedTransaction: new Uint8Array(encoder.encode(signed)) };
      }),
    );
  };

  #signMessage: SolanaSignMessageMethod = async (...inputs) => {
    return Promise.all(
      inputs.map(async ({ account, message }) => {
        const signature = await signBytes(this.#keysFor(account).privateKey, message);
        return { signedMessage: message, signature: new Uint8Array(signature) };
      }),
    );
  };
}

let registered = false;

/** Makes the demo wallet show up next to installed wallets. Safe to call more than once. */
export function registerDemoWallet(): void {
  if (registered || typeof window === "undefined") return;
  registered = true;
  registerWallet(new DemoWallet());
}

export const DEMO_WALLET_NAME = "Demo wallet";
