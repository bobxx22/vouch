# Vouch for Android: notes for the Solana Mobile track

Everything a judge or a reviewer needs about the native app: what it is, how to try it, a script for the
phone video, and the text of the track entry. The code is in [`mobile/`](../mobile); its own
[README](../mobile/README.md) covers the build.

- [What it is](#what-it-is)
- [Try it](#try-it)
- [Phone video, 45 to 55 seconds](#phone-video-45-to-55-seconds)
- [Track entry](#track-entry)
- [What it does not do yet](#what-it-does-not-do-yet)

## What it is

A native Android app (Expo and React Native, started from the official `expo-kit-minimal` template of
`npx solana-mobile@latest create`). No WebView and no wrapped website: every screen is native views, and
every payment is a transaction of the Vouch program that the wallet app on the phone signs through Mobile
Wallet Adapter.

| Screen | What happens on Solana |
|---|---|
| Wallet | Seeker Connect session (Mobile Wallet Adapter 2.0): authorize on `solana:devnet`, cached authorization, disconnect. SOL and USDC balances from `getBalance` and `getTokenAccountsByOwner`. |
| Faucet | The sponsored faucet sends the program's `public_claim_faucet` (1,000 test USDC) and a little SOL for fees. |
| Feed | Posts are program accounts (`Post`, `Auction`), read through the Vouch API and joined with their pictures. |
| Post → Support | `supporter_contribute`: USDC moves into the post's escrow vault (a token account owned by the post PDA). Built on the phone with the Codama client and Solana Kit, simulated, signed in the wallet, confirmed by polling. |
| Profile → Tip | `supporter_tip_creator`: USDC straight to the creator, counted in the on-chain `SupporterStats` that gates supporter-only stories. |
| After each payment | The signature, "Confirmed on Solana devnet" and a link to Solana Explorer. |
| A settled wheel auction | The wheel is replayed from the 32-byte VRF output in the `Auction` account: each round is `sha256(randomness, round)`, recomputed on the phone and compared with the stored winner and knock-out order. |

## Try it

1. Install `vouch.apk` on an Android phone (Android 7 or newer, arm64).
2. Put the wallet app on **devnet**. Phantom: Settings → Developer Settings → Testnet Mode → Solana
   Devnet. Solflare: Settings → General → Network → Devnet.
3. Vouch → **Wallet** → **Connect wallet** → approve in the wallet.
4. **Get test USDC**: 1,000 test USDC and SOL for fees arrive in a few seconds.
5. **Feed** → open a post → **Support** → `$5` → approve in the wallet → **View on Solana Explorer**.
6. **People** → `@nova` → **Tip** → `$1` → approve.

The same posts and profiles are on the web at https://vouch-psi-six.vercel.app: a contribution made on the
phone shows up there at once.

## Phone video, 45 to 55 seconds

Record the phone's screen (portrait). Have the wallet already set to devnet and unlocked.

| Time | On screen | Say or caption |
|---|---|---|
| 0:00 | The Vouch icon, the app opens on the feed | "Vouch on Android: asks, promises and wheel auctions, every dollar in escrow on Solana." |
| 0:05 | Wallet tab → **Connect wallet** → the wallet's approval sheet → back in Vouch with the address | "Mobile Wallet Adapter: the wallet on the phone approves the connection." |
| 0:13 | **Get test USDC** → the balance jumps to $1,000 | "Devnet faucet: test USDC and SOL for fees." |
| 0:19 | Feed → scroll two cards → open one | "Posts are accounts of our program." |
| 0:24 | **Support** → tap `$5` → **Support with $5** → the wallet shows the transaction → approve | "The app builds `supporter_contribute`; the wallet signs it." |
| 0:33 | "Confirmed on Solana devnet" → **View on Solana Explorer** → the transaction page | "Confirmed, with the escrow vault and the program in the transaction." |
| 0:39 | Back → People → `@nova` → **Tip** → `$1` → approve → confirmed | "A tip goes straight to the creator and counts as on-chain support." |
| 0:45 | `@nova` → "Which snack do I eat live tonight?" → **Replay the wheel** → "Verified on this phone" | "The wheel is replayed from on-chain randomness. Native, signed by your own wallet, verifiable." |

Tips for the recording: use the phone's own screen recorder; keep notifications off; if the wallet asks for
a passcode, enter it before recording so only the approval is on screen.

## Track entry

**Name:** Vouch for Android

**One line:** A native Android app for supporting people on Solana: escrowed contributions, bonded
promises, wheel auctions and tips, each signed in your own wallet through Mobile Wallet Adapter.

**Description of the integration:**

> Vouch for Android is a native Expo / React Native app scaffolded from the official Solana Mobile
> template (`npx solana-mobile@latest create`, `expo-kit-minimal`). It is not a WebView or a wrapped PWA.
>
> Wallet: `@solana-mobile/seeker-connect-react-native` (Seeker Connect over Mobile Wallet Adapter 2.0).
> The app authorizes on `solana:devnet`, caches and restores the authorization, and works with the
> Seeker's own wallet as well as Phantom, Solflare and Backpack on any Android phone.
>
> Transactions: the app builds the instructions of our own Anchor program
> (`BtDABTrFMY6h2XjnbdcLVLfmTBM9CrCs8Hw6T6L4iCtk` on devnet) on the phone with the Codama-generated client
> and `@solana/kit`: `supporter_contribute` (USDC into a post's escrow vault, with the option to back in a
> wheel auction) and `supporter_tip_creator` (a tip counted in on-chain supporter stats). Each transaction
> is simulated first, signed in the wallet through MWA (`signTransactions`, with `signAndSendTransactions`
> as the fallback), broadcast and confirmed by polling, and linked to Solana Explorer.
>
> Around that: a native feed of the program's posts with pull to refresh and endless scrolling, post and
> profile screens, a devnet faucet button so a judge can pay within a minute, the wheel of a settled
> auction replayed on the phone from the VRF output stored on-chain and checked against the stored
> result, a bottom sheet that follows the finger, the app's own number pad for amounts, and haptics for
> presses, selections and confirmed payments.

**Code:** https://github.com/bobxx22/vouch/tree/main/mobile (wallet provider:
`mobile/components/seeker-wallet-provider.tsx`; transactions: `mobile/solana/`)

**APK:** attached to the GitHub release (`vouch.apk`, SHA-256 in `vouch.apk.sha256`).

## What it does not do yet

- Creating posts, claiming, refunds, the promise review and spinning a wheel are on the web app; the phone
  shows their state, takes the payments and replays a wheel that has stopped.
- Stories and their supporter gate (the app already shows the on-chain support total they check).
- Sign-In With Solana for likes, comments and follows.
- Seeker extras: Seeker Genesis Token checks and `.skr` names.
