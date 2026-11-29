# Vouch for Android

The native Android client of [Vouch](../README.md): the feed of asks, promises and wheel auctions, escrowed
contributions and tips, all signed by the wallet app on the phone through **Mobile Wallet Adapter**.

It is a real React Native app (Expo, no WebView), scaffolded from the official Solana Mobile template
(`npx solana-mobile@latest create -t gh:solana-mobile/templates/mobile/expo-kit-minimal`) and built on the
same on-chain program and the same generated client as the web app.

|                 |                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cluster         | devnet                                                                                                                                            |
| Program         | [`BtDABTrFMY6h2XjnbdcLVLfmTBM9CrCs8Hw6T6L4iCtk`](https://explorer.solana.com/address/BtDABTrFMY6h2XjnbdcLVLfmTBM9CrCs8Hw6T6L4iCtk?cluster=devnet) |
| Test USDC mint  | `75UvCoSERRgfJknKe7rMgw4DgsS5fba6dVMh1aEPj3Wc`                                                                                                    |
| Package         | `app.vouch.mobile`                                                                                                                                |
| Minimum Android | 7.0 (API 24)                                                                                                                                      |

## What it does

- **Wallet** — connect and disconnect through Seeker Connect / Mobile Wallet Adapter (the Seeker's own
  wallet, Phantom, Solflare, Backpack), the address, SOL and test USDC balances read from the cluster.
- **Faucet** — one tap asks the sponsored devnet faucet for 1,000 test USDC and a little SOL for fees, so
  a new wallet can pay within seconds.
- **Feed** — open posts of all three kinds, newest first, with filters, pull to refresh and endless
  scrolling. The numbers are the program's accounts, read through the Vouch API.
- **Post** — picture, terms, the amount raised as the largest thing on the screen, supporters, the rule
  of its escrow in a sentence, and **Support**: the program's `supporter_contribute`, built on the phone
  and signed in the wallet. Auctions let you pick the option to back.
- **Profile** by `@username` (resolved through the on-chain username record) with the reputation the
  program counted, the creator's posts, and **Tip**: `supporter_tip_creator`.
- **The wheel, replayed** — a settled wheel auction spins again on its page: each round lands where the
  program's `sha256(randomness || round)` put it, recomputed on the phone from the VRF output stored in
  the auction account, and the result is compared with the stored one ("Verified on this phone").
- Every confirmed payment links to **Solana Explorer**.

## How a payment travels

```mermaid
sequenceDiagram
  participant A as Vouch app
  participant R as RPC
  participant W as Wallet app
  participant C as Solana devnet
  A->>A: build the instruction (generated client + Solana Kit)
  A->>R: latest blockhash, simulate
  R-->>A: ok, or the program's reason in words
  A->>W: sign (Mobile Wallet Adapter session)
  W-->>A: signed transaction
  A->>R: send, re-send until seen
  R->>C: transaction
  A->>R: poll the signature status
  R-->>A: confirmed
  A->>A: amount, "Confirmed", link to Explorer
```

- **Instructions** come from the Codama-generated client in [`generated/vouch`](generated/vouch), the
  same output as `app/src/generated/vouch`. [`solana/actions.ts`](solana/actions.ts) derives the PDAs
  (vault, contribution, supporter stats, the auction when an option is backed) and returns the
  instructions; the wallet's address is a signer placeholder until the wallet signs.
- **Simulation first.** [`solana/send.ts`](solana/send.ts) compiles a v0 transaction and simulates it
  before the wallet opens, so "not enough test USDC" or "you cannot support your own post" is a sentence
  in the sheet, not a failed transaction ([`solana/errors.ts`](solana/errors.ts)).
- **Signing** goes through [`components/seeker-wallet-provider.tsx`](components/seeker-wallet-provider.tsx),
  a React provider over `@solana-mobile/seeker-connect-react-native`. When the wallet can sign without
  sending, the app broadcasts the signed transaction itself and keeps re-sending until it lands; a wallet
  that only offers "sign and send" does that part, and the app only watches for the signature. The Wallet
  tab has a switch for it ("Who sends a signed transaction"), in case a wallet behaves differently.
- **Confirmation** is polling over HTTP, never a WebSocket: the wait always ends with "confirmed", the
  program's error, or "expired, nothing was charged".
- **RPC** is the Vouch API's proxy with the public devnet endpoint as a fallback
  ([`solana/rpc.ts`](solana/rpc.ts)). No key ships in the app.
- **Polyfills** ([`polyfill.js`](polyfill.js)): `react-native-quick-crypto` provides `crypto.subtle`,
  which Solana Kit uses to hash PDA seeds.

The app holds no key and has no backend of its own. It reads the same JSON API as the browser
([`api/client.ts`](api/client.ts)) and never sends it a signature.

## Install the APK

1. Copy `vouch.apk` to the phone and open it (allow "install unknown apps" for the file manager or
   browser when Android asks).
2. Set the wallet app to **devnet**:
   - Phantom: Settings → Developer Settings → Testnet Mode → Solana Devnet.
   - Solflare: Settings → General → Network → Devnet.
3. Open Vouch → **Wallet** → **Connect wallet** and approve in the wallet.
4. **Get test USDC** (the faucet also sends SOL for fees).
5. **Feed** → open a post → **Support** → pick an amount → approve in the wallet → **View on Solana
   Explorer**.
6. **People** → a creator (`@nova`) → **Tip**.

## Build it

Requirements: Node 20+, JDK 17 and the Android SDK (platform 37, build-tools 37.0.0, NDK 27.1.12297006,
CMake 3.22.1; Gradle downloads what is missing once the SDK licences are accepted).

```bash
cd mobile
npm install
npm run typecheck && npm run lint:check && npm test

# a development build on a connected phone or emulator
npm run android

# the release APK → dist/vouch.apk (+ dist/vouch.apk.sha256), for 64-bit and 32-bit ARM phones
npm run apk
npm run apk -- --archs=arm64-v8a,x86_64   # add x86_64 for an emulator
```

`npm run apk` runs `expo prebuild` and `gradlew assembleRelease`. The release is signed with the keystore
named in `~/.config/vouch/keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`);
the [`with-release-signing`](plugins/with-release-signing.js) config plugin writes that into the generated
Gradle project. Without the file the APK is signed with the debug keystore. No keystore is in the
repository.

On Windows the native build needs long paths: enable `LongPathsEnabled` and use ninja 1.12 or newer (the
one bundled with the SDK's CMake 3.22.1 is 1.10 and cannot create the deep object directories).

### Configuration

| Variable              | Default                            | What it is                                                            |
| --------------------- | ---------------------------------- | --------------------------------------------------------------------- |
| `EXPO_PUBLIC_API_URL` | `https://vouch-psi-six.vercel.app` | The Vouch web app, whose API serves the feed, profiles and the faucet |
| `EXPO_PUBLIC_RPC_URL` | `<API URL>/api/rpc`                | JSON-RPC endpoint; the public devnet endpoint is the fallback         |

### Tests

`npm test` runs 101 tests in Node against real React Native (only the native modules are stubbed):

- every screen rendered and driven: the feed and its filters, a post with the whole payment (amount pad,
  presets, minimum, wallet stages, the confirmed state, the Explorer link, a refusal in words), the profile
  and a tip, the wallet with connect, faucet and disconnect, people search, the home tabs;
- the wallet provider (restore, connect, disconnect, connect-then-pay, sign-only or sign-and-send);
- sign / send / confirm against a fake cluster (the wire format, re-sending, expiry, the fallback);
- instruction builders, amounts and formatting;
- the wheel math against the vectors printed by the Rust code, and the replay against three wheels that
  the live VRF oracle settled on devnet.

With `VOUCH_LIVE=<a devnet wallet holding SOL and test USDC>` four more build a contribution to every open
kind of post and a tip, and run them through `simulateTransaction` against the deployed program (signature
checks off, nothing is sent).

## Layout

| Path                   | What is there                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| `app/`                 | Routes (Expo Router): home with its three tabs, `post/[address]`, `u/[handle]`                  |
| `features/`            | Screens: feed, post (with the wheel replay), profile, people, wallet, and the payment sheet     |
| `components/`          | The wallet provider and the UI kit (button, sheet, amount pad, progress, avatar)                |
| `solana/`              | Deployment constants, PDAs, instruction builders, RPC, send and confirm, errors, the wheel math |
| `generated/vouch/`     | The program client generated by Codama from `idl/vouch.json`                                    |
| `api/`                 | The JSON API client, response types and query keys                                              |
| `constants/theme.ts`   | The design tokens of the web app as plain values                                                |
| `plugins/`, `scripts/` | Release signing and the APK build                                                               |

## Design

The same visual language as the web app ([docs/design-system.md](../docs/design-system.md)): a black stage,
hairline grids, one white pill per screen, mono uppercase labels, Geist, and numbers as the loudest thing
on a screen. The purple-to-green gradient appears only on the funding bar of the post in focus, the ring
of a profile picture, the wheel with its button, and the mark. Motion is native: controls sink under the finger, the payment sheet
follows a drag and closes on a flick, amounts are typed on the app's own pad, and presses, selections,
confirmations and errors each have their own haptic.

## Credits

Scaffolded from Solana Mobile's `expo-kit-minimal` template (Apache-2.0, see
[TEMPLATE-LICENSE](TEMPLATE-LICENSE)). Everything else in this folder is under the repository's
[MIT licence](../LICENSE).
