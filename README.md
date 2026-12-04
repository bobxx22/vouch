# Vouch

**Promises with money behind them.** "I'll run a marathon if we raise $500": on Vouch the $500 waits in a Solana
escrow and the creator locks a bond of at least 10% of the goal. Promise kept: the creator is paid and gets the
bond back. Promise broken: supporters take their money back and share the bond.

The same escrow also runs all-or-nothing fundraisers, streamer wheel auctions decided by verifiable randomness,
and supporter-only stories.

[![CI](https://github.com/bobxx22/vouch/actions/workflows/ci.yml/badge.svg)](https://github.com/bobxx22/vouch/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-14F195.svg)](LICENSE)

| | |
|---|---|
| Live app | **https://vouchsupport.vercel.app** (devnet; a demo wallet is connected on the first visit) |
| Demo video | **https://www.youtube.com/watch?v=iG_6sQ23CD0** (2:16, the live app on devnet) |
| Program (devnet) | [`BtDABTrFMY6h2XjnbdcLVLfmTBM9CrCs8Hw6T6L4iCtk`](https://explorer.solana.com/address/BtDABTrFMY6h2XjnbdcLVLfmTBM9CrCs8Hw6T6L4iCtk?cluster=devnet) |
| Test USDC mint (devnet) | [`75UvCoSERRgfJknKe7rMgw4DgsS5fba6dVMh1aEPj3Wc`](https://explorer.solana.com/address/75UvCoSERRgfJknKe7rMgw4DgsS5fba6dVMh1aEPj3Wc?cluster=devnet) |
| Android app | [mobile/](mobile): native, signs through Mobile Wallet Adapter ([notes for the Solana Mobile track](docs/mobile-app.md)) |
| How it works | [docs/architecture.md](docs/architecture.md) |
| How it looks, and why | [docs/design-system.md](docs/design-system.md) |

Built for the Dev3pack Global Hackathon (27–29 November 2026).

## The problem

People already pay each other's bills, fund strangers' promises and vote with money on what a streamer does
next. It happens in fiat apps and donation widgets, where:

- an "I'll do X if we raise $500" is just a sentence. Nothing happens to the money if X never happens;
- a "wheel of fortune" on stream is a browser animation the streamer controls;
- "supporters only" content is whatever a platform's database says it is.

Everything rests on trust in the person asking and in the platform in the middle.

**Who it is for first: Ukraine.** Here, sending money to a stranger's fundraiser is an everyday habit: a link to a
collection jar in a chat or under a stream, and a report at the end if the organiser posts one. The supporter has
no way to take the money back if the goal is missed or the report never comes. Vouch adds that missing half: a
deadline, an escrow, a bond and a proof. It runs on devnet with test money today; real use needs an audit and
mainnet USDC (see [Roadmap](#roadmap)).

## What Vouch does about it

| You see | What backs it on Solana |
|---|---|
| **Ask**: "$1,000 for my dog's surgery" | Money goes into a per-post escrow account. All-or-nothing asks refund themselves: if the goal is missed, each supporter takes their money back, no approval needed. |
| **Promise**: "I run a marathon if we raise $500" | The creator locks a **bond**. Funds stay in escrow until a proof is submitted (its SHA-256 goes on-chain) and supporters accept it. A broken promise refunds everyone and splits the bond between them. |
| **Wheel auction**: "Which game do I finish next?" | A paid vote. The result comes from a **verifiable random function**; the program computes the winner on-chain and the page replays exactly that result, round by round. Backers win nothing: it is a vote, not a bet. |
| **Supporter-only stories**: "Supporters $5+" | The program keeps a running total of what each wallet gave each creator. The server reads that number from the chain before it hands out a link. |
| **Blinks** | Every post and profile is a Solana Action: people can back or tip from wherever the link is posted. |
| **Solana Pay** | Every open post and every profile has a QR: a wallet app on a phone scans it and pays through the same program instruction. |
| **Reputation** | Promises kept and broken, amounts received: counters in the creator's on-chain profile, written only by the program. |

## Try it in a minute

On the first visit the feed opens with the demo wallet already connected and a **Try Vouch in 30 seconds**
card: one tap for test money, then back a fundraiser, back an option on a wheel, tip a creator and unlock a
supporter-only story. Each step ticks itself off when its transaction is confirmed on-chain and links it on
Explorer. Or step by step:

1. Open the app and press **Connect wallet → Demo wallet**. It gives you three throw-away devnet accounts
   in your browser, so you can play creator and supporter without installing anything. (Wallet Standard
   wallets such as Phantom, Solflare and Backpack, and Mobile Wallet Adapter wallets on Android, connect
   the same way: switch them to devnet first.)
2. Open **Faucet** and press **Get test funds**: 1,000 test USDC and a little SOL arrive, you sign nothing.
3. Scroll the feed (cards, compact rows or a grid) and press **Support** on a post, or open it and back it.
4. Tap a story ring with a lock. Tip the creator the missing amount and watch the story open.
5. Create an auction with a 3-minute deadline, switch to another demo account, back two options, switch
   back, spin the wheel, then open **Show every draw** and the oracle's transaction.

## How the important parts work

A longer, plain-language version with diagrams is in [docs/architecture.md](docs/architecture.md).

```mermaid
flowchart LR
  UI[Next.js app] -- signed transactions --> P[Vouch program]
  UI -- JSON --> API[Next.js route handlers]
  API -- reads accounts --> P
  API --> DB[(Postgres:<br/>text, follows, stories)]
  API --> ST[(Storage:<br/>public + private files)]
  P --> V[(Escrow vault per post)]
  P -- CPI: request randomness --> VRF[MagicBlock VRF]
  VRF -- verified callback --> P
```

**Escrow.** Each post owns a token account at a program-derived address. Tokens enter it in
`supporter_contribute` and leave it only in `creator_claim` or `public_refund_supporter`, each guarded by the
post's state. There is no admin withdrawal.

**No keeper.** State changes that depend on time (deadline passed, review window over) are applied lazily at
the start of every instruction. Every non-final state has a time-out that ends in a payout or in refunds, so
money cannot be stranded by someone going silent, including the arbiter and the randomness oracle: an
unanswered spin opens refunds seven days after the first request, however often it is requested again.

**Bond and review.** A promise needs a bond of at least 10% of its goal. The creator picks the review window,
and supporters see it before they fund. After the proof: unanimous approval pays at once; a majority by
amount pays after half of the review window; silence approves at the end; a single dispute freezes the
payout for the arbiter. Losing a dispute, giving up after being funded, or missing
the delivery deadline slashes the bond to the supporters, pro rata.

**The wheel.** `creator_spin_wheel` freezes the auction and makes a CPI to the VRF program. The oracle's
proof is verified on-chain by the VRF program, which then calls back into Vouch; the callback accepts only a
signer that the VRF program alone can produce. Vouch derives every round as `sha256(randomness || round)`,
stores the randomness, the knock-out order and the winner. The browser runs the same function (a TypeScript
port checked against vectors printed by the Rust code) and animates the wheel to the exact landing angle of
each round. The frontend never generates an outcome.

**Not gambling.** All auction money goes to the creator. No instruction pays a backer anything that depends
on the random result; the only path back to a backer is a refund of their own contribution when an auction is
cancelled or abandoned.

**Story gating.** Stories are stored privately. For a supporters-only story the server reads
`SupporterStats(creator, viewer)` from the chain on every request and compares it with the story's threshold;
only then does it issue a five-minute signed link. Everyone else gets a ~1 KB blurred preview and a "Tip $X to
unlock" button that sends a real on-chain tip.

## What is used from Solana

- **Anchor 1.2 program** (Rust): 21 instructions, PDA escrow vaults, an explicit status machine, on-chain
  reputation and supporter totals. 60 tests, most of them running the compiled program in LiteSVM next to the
  real SPL Token and VRF programs.
- **Verifiable randomness** through a CPI to MagicBlock VRF with a program-signed request and an
  identity-checked callback.
- **Solana Actions / Blinks** for every post and profile, built from the same instruction builders as the app.
- **Solana Pay transaction requests**: "Pay with phone" shows `solana:<https link>` as a QR. A wallet app
  fetches the transaction from the app (the Blink endpoint answers both specs), so a payment from a phone
  goes through `supporter_contribute` or `supporter_tip_creator` and counts in the on-chain supporter
  totals like any other.
- **Reading the chain back instead of trusting clients**: the server decodes the program's own events from
  confirmed transactions (walking the log as a call stack, so another program cannot forge them) for the
  live column, the activity history, notifications and the tour's checklist.
- **@solana/kit 8** plugin clients, **Wallet Standard** wallets, **Mobile Wallet Adapter** registration for
  Android / Seeker, installable as a PWA.
- **Codama**-generated TypeScript client from the IDL (CI fails if it drifts).
- **Sign-In With Solana** sessions; an RPC proxy so the keyed endpoint never ships to the browser.
  Transactions are confirmed by polling that proxy, so no payment waits on a WebSocket.
- Explorer links on every money action; the escrow vault of every post is one tap away.
- **A native Android app** ([mobile/](mobile)) that builds the same program instructions on the phone and
  has them signed by the wallet app through **Seeker Connect / Mobile Wallet Adapter**.

## Android app (Solana Mobile)

Vouch is also a native Android app: Expo and React Native, started from the official Solana Mobile
template (`npx solana-mobile@latest create`, `expo-kit-minimal`). It is not a WebView and not the PWA in
a wrapper; every screen is native, and every payment is a transaction of the Vouch program that the
wallet app on the phone signs.

- **Wallet through Mobile Wallet Adapter** (Seeker Connect): the Seeker's own wallet, Phantom, Solflare
  or Backpack. Connect, disconnect, the address, SOL and test USDC balances.
- **A faucet button** for test USDC and SOL, so a new wallet can pay within a minute.
- **The feed** of asks, promises and auctions with filters, pull to refresh and endless scrolling.
- **A post**: picture, terms, the amount raised as the largest thing on the screen, supporters, and
  **Support** (`supporter_contribute` into the post's escrow vault; for an auction, on the option picked).
- **A profile** by `@username` with the reputation the program counted, and **Tip**
  (`supporter_tip_creator`).
- **The wheel of a settled auction, replayed**: every round lands where `sha256(randomness || round)` put
  it on-chain, recomputed on the phone from the VRF output in the auction account and compared with the
  stored winner ("Verified on this phone").
- **Solana Explorer** one tap after every confirmed payment.

The instructions are built on the phone with the same Codama-generated client and `@solana/kit` as the
web app, simulated before the wallet opens (so a refusal is a sentence, not a failed transaction),
signed through MWA and confirmed by polling. The app runs on devnet against the program and the mint
listed above.

**Phone demo** of the wallet flow, recorded on a real Android phone (60 s):
[vouch-android-demo.mp4](https://github.com/bobxx22/vouch/releases/download/android-v1.0/vouch-android-demo.mp4).

**Install:** download `vouch-android.apk` from the
[GitHub release](https://github.com/bobxx22/vouch/releases/tag/android-v1.0) to an Android phone and open
it. Use a Mobile Wallet Adapter wallet set to devnet; the payment flow was verified end to end with
**Jupiter Mobile** (devnet). Then in Vouch: Wallet → Connect wallet → Get test USDC → Feed → a post →
Support → approve in the wallet → View on Solana Explorer.

Wallets warn about apps they do not know yet: Jupiter shows a warning that can be dismissed; Phantom
and Solflare currently refuse to sign for an app installed outside a store, whatever the app does (the
app links itself to the site with Digital Asset Links and verified App Links, and Android verifies both
domains, but these wallets keep their own allow-lists). A store listing, or the Seeker's own wallet,
removes that step.

How it is built, how to build the APK and how a payment travels: [mobile/README.md](mobile/README.md).
A 45-second script for the phone video and the track entry: [docs/mobile-app.md](docs/mobile-app.md).

## Repository

```
programs/vouch/      Anchor program
  src/instructions/    one file per area: create, contribute, settle, promise, auction, tip, ...
  src/state/           accounts and the post state machine
  src/wheel.rs         the wheel math (pure functions, unit tested)
  tests/               LiteSVM integration tests + VRF program fixture
idl/vouch.json       committed IDL
app/                 Next.js 16 app (App Router, React 19, Tailwind 4)
  src/app/             pages and API route handlers (including /api/actions/* Blinks)
  src/components/      feed, post, auction wheel, promise panel, stories, profile, wallet, settings
  src/lib/i18n/        dictionaries: English (the source and the type) and Russian
  src/lib/solana/      instruction builders, PDAs, wheel port, status mirror
  src/lib/server/      chain reads, database, storage, sessions, story gating
  src/generated/vouch/ generated program client (do not edit)
  scripts/             devnet setup, smoke test, seeding, arbiter tool
mobile/              native Android app (Expo, React Native, Seeker Connect / Mobile Wallet Adapter)
  app/, features/      routes and screens: feed, post, profile, people, wallet, the payment sheet
  solana/              PDAs, instruction builders, simulate / sign / send / confirm
  generated/vouch/     the same generated program client as the web app
db/schema.sql        off-chain schema (same statements the app applies on start)
docs/                architecture, design system, demo script, notes on the Android app
```

## Run it locally

Requirements: Node 24+, pnpm 12. For the program: Rust (the pinned toolchain installs itself), Solana CLI
4.3 and Anchor CLI 1.2.2.

```bash
cd app
pnpm install
pnpm dev            # http://localhost:3000
```

That is enough to use the app against the deployed devnet program: with no configuration it uses the public
devnet RPC, an embedded Postgres (PGlite) and a local folder for uploads under `app/.data/`.

Optional settings go into `.env.local` in the repository root; [.env.example](.env.example) explains each
one. The sponsored faucet needs a funded devnet keypair (`DEPLOYER_KEYPAIR_PATH` or `FAUCET_SECRET_KEY`);
without it, wallets that already hold SOL can still claim test USDC themselves.

Program:

```bash
anchor build                 # builds target/deploy/vouch.so and the IDL
cargo test -p vouch          # unit + LiteSVM integration tests (needs the build above)
cd app && pnpm generate      # regenerate the TypeScript client from the IDL
```

Useful scripts (run from `app/`):

| Command | What it does |
|---|---|
| `pnpm test` | wheel math against the Rust vectors; transaction size of the largest auction; saved preferences; the data download and deletion endpoints against real sign-ins; the dictionaries (nothing untranslated, every server sentence covered, the money rule worded like the Blink) |
| `pnpm typecheck` / `pnpm lint` / `pnpm build` | the same checks CI runs |
| `pnpm script devnet-setup` | one-time: create the test mint and the program config |
| `pnpm script devnet-smoke` | full auction flow on devnet against the live VRF oracle |
| `pnpm script seed` | demo creators, posts, support, comments and stories (re-runnable) |
| `pnpm script seed stories` | refresh the 24-hour demo stories |
| `pnpm script resolve-dispute <post> <creator\|supporters>` | the arbiter's ruling from the command line |
| `pnpm script db-schema` | write `db/schema.sql` |
| `pnpm script demo-back <1-3> <post> <usd> [option]` | back a post from a demo wallet account (needs the local dev seed) |

In development the page shows a small **Live / Worst case / Empty / One** switch. It swaps the API for stress
fixtures (the longest title the program stores, sixteen options with 32-byte labels, nine-figure amounts,
right-to-left, CJK and Ukrainian text at the byte limits, empty lists), so layouts are checked against the
worst data the system can hold, not only against tidy demo content. Switch the language to Russian in
Settings to add the longer labels of a translation to the same test. It is not part of production builds.

## Deploying

The app is a standard Next.js project in `app/`.

1. **Database and storage:** create a Supabase project. Nothing has to be created by hand: the app applies the
   schema on start and creates its two storage buckets (`vouch-public`, `vouch-private`). The same SQL is in
   [db/schema.sql](db/schema.sql) if you prefer to run it yourself.
2. **Hosting:** import the repository into Vercel with **Root Directory = `app`** and set:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_APP_URL` | the public URL of the deployment |
| `SESSION_SECRET` | 32+ random bytes, hex |
| `HELIUS_API_KEY` or `SOLANA_RPC_URL` | a devnet RPC with decent rate limits |
| `DATABASE_URL` | Supabase → Connect → Transaction pooler connection string |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project settings → API |
| `FAUCET_SECRET_KEY` | JSON array of a dedicated devnet keypair with a few SOL |

3. Run `SEED_APP_URL=https://<your-app> pnpm script seed` once to fill the new database with the demo content
   (`pnpm script seed stories` refreshes the 24-hour stories). Its pictures and avatars are generated by
   `app/scripts/posters.ts`; no third-party image is used.

## How Vouch uses Supabase

- **Postgres** holds everything that is not money: profiles' text, follows, likes, comments, stories,
  notifications, blocks, saved and hidden posts, reports. The app applies its schema and numbered
  migrations on start; every table has row level security on with no policies, so the public keys can read
  nothing and all access goes through the server after a wallet session check.
- **Storage**: two buckets, `vouch-public` (avatars, post pictures) and `vouch-private` (story media and
  proofs), the private one served only through short-lived signed links after the server has checked the
  viewer's on-chain support.
- **Realtime (Broadcast)**: after a confirmed action the server sends a hint through the Realtime REST
  endpoint with the service key (`vouch:post:<address>` for money, comments and status, `vouch:feed` for
  money anywhere, `vouch:wallet:<address>` for a new notification). Browsers subscribe with the anonymous
  key to these public channels and refetch what changed. No table is published through
  `postgres_changes`, a hint carries no data, and money is still read from the chain. Without Supabase
  (local development on the embedded database) nothing connects and the pages refetch periodically.

## Built before and during the hackathon

The hackathon rules allow starting early and ask for transparency. The commit history is the record; in short:

- **Before kickoff (26 November 2026):** the program with its tests and the devnet deployment, the test mint
  and faucet, the generated client, and the web app: wallet connection and demo wallet, sign-in, the feed,
  post pages, creating all three kinds of posts, contributions, claims and refunds, the three wheel modes with
  on-chain VRF, the promise flow with proofs, votes and disputes, profiles with follows and tips,
  supporter-only stories, Blinks, seed data, CI and this documentation.
- **During the hackathon (27–29 November 2026):**
  - **Android app** ([mobile/](mobile), 28–29 Nov): a native Expo / React Native client from the
    official Solana Mobile template. Wallet connection through Seeker Connect / Mobile Wallet Adapter,
    the feed, post and profile screens, contributions and tips built on the phone with the generated
    program client and signed in the wallet app, a devnet faucet button, Explorer links, the wheel of a
    settled auction replayed and verified from its on-chain randomness, a signed APK. 105 tests: the
    screens rendered on real React Native, the wallet provider, sign / send / confirm, the wheel math
    against the Rust vectors and against three wheels settled on devnet.
  - **Collapsible navigation rail** on wide screens: a button and the `[` key, icons with tooltips when
    collapsed, the state remembered per browser and applied before the first paint.
  - **Settings as a page** (`/settings`): sections with their own addresses (Account, Notifications,
    Privacy and safety, Preferences, Your activity, Your data, Help and about), a search that finds
    any setting and marks its row, and on phones a list of sections with a page for each.
  - **Reputation that explains itself:** a profile shows money received, followers, reliability
    (promises kept out of promises judged, "New" until one is) and track record (campaigns carried
    through to a payout). Each figure opens an explanation with the formula and a link to the
    on-chain Profile account.
  - **Notifications:** contributions, tips, comments, followers, promise progress, wheel spins and
    results, new stories; a bell with the unread count, an inbox and per-kind switches. Money and
    on-chain progress are read back from confirmed transactions (the program's own events in the
    logs), never taken from the client.
  - **Your activity:** payments read from the chain with Explorer links, and the wallet's comments,
    likes, follows and stories, each removable.
  - **Blocking** (silent, off-chain) and **closing the account** (off-chain data deleted, profile
    hidden, on-chain records explained as permanent), plus **Help and about** with FAQ, changelog,
    terms and privacy notes.
  - **The feed's right column** (from 1280px): a checklist to finish one's profile, the latest
    contributions and tips decoded from the program's transactions, posts about to close, and creators
    to follow ranked by their on-chain record.
  - **A 30-second tour** for new visitors (demo wallet connected on the first visit, test money in one
    tap, four on-chain steps that tick themselves off with Explorer links), and **production demo data**:
    four creators with generated avatars, 17 posts, five of them with generated pictures at every stage
    (a promise with its proof under review, a promise kept and paid out, a wheel spun by the VRF oracle),
    and stories including supporter-only ones.
  - **Solana Pay QR codes** on every open post and every profile (transaction requests served by the
    Blink endpoints), and **live updates through Supabase Realtime Broadcast**.
  - **Download my data / Delete my data:** a JSON file with every row stored under the signed-in wallet, and
    a deletion of the off-chain part (profile details, avatar, comments, likes, follows, stories and their
    media, story views) confirmed by typing the @username. The panel says plainly what is on-chain and
    cannot be deleted by anyone.
  - **Feed as a grid** and **sound for the wheel** (ticks, a landing, a chord for
    the winner), synthesised in the browser.
  - **Two languages: English and Russian.** All interface text lives in typed dictionaries
    (`app/src/lib/i18n`), with a switch in Settings; numbers, dates, plurals and the server's error
    sentences follow the language, and both languages are set in the same typeface. The layouts were
    then stress-tested in Russian with Ukrainian worst-case content at 375 px and 320 px, and what
    broke was fixed.
  - **A "Dimmed" theme:** the same dark palette one step lighter, as an option next to the default.
    Only surface and grey tokens change; the brand colours, the shapes and the type stay.
  - **Second design pass:** an introduction card for first-time visitors (what Vouch is, how the
    money works, the three kinds of post as shortcuts, over shader artwork with a CSS fallback),
    the 30-second tour as its own card, one colour per kind of post across the app, feed cards
    ordered as what / money and terms / actions, a profile that leads with its figures, and a
    flash of light when a supporter-only story unlocks on screen.
  - **Visual redesign.** The first version turned every control into a parallelogram and gave most of
    them a fill, so nothing stood out. The interface was redrawn after studying solana.com
    ([docs/design-system.md](docs/design-system.md) has the measurements and the rules): a black stage
    with hairline grids, one white pill as the primary action of a screen and outlines or text for
    the rest, mono uppercase labels, Geist for Latin and Cyrillic, round avatars. The gradient is kept
    for story rings, the funding bar and the wheel; the slant for the mark and the cut end of the
    funding bar. The feed's seven filter buttons became underlined tabs, one sort menu and an icon
    pair; adding a story is a ring in the story row. Only tokens, shared components and class names
    changed: no logic, API, program or transaction code. Checked at 1280, 375 and 320 px in both
    themes and both languages, with worst-case data.
  - **A feed of full cards**, now the default view: who and when, a 4:5 picture (or the title set large
    on the glow of its kind), likes, comments, share / Blink and Support on one row, the money as the
    largest type, the description with "more". Double tap to like. Endless scrolling over keyset
    cursor pagination in `/api/feed` (no repeats, stable order), lazy pictures, videos that play only
    while their card is in focus, filters in the address, and the way back from a post lands on the
    same card.
  - **A feed that fits the screen, without swipes** (28 Nov, afternoon). Swiping money left and right
    felt wrong for people asking for help, so the swipe deck is gone. Three views remain: **Cards**
    (who, title, picture, actions, money: one card fits the window on a phone and a computer; a
    picture is at most a little over half the window high and is fitted whole on a blurred copy of
    itself instead of being cropped; a post without a picture is a short text block, not an empty
    frame), **Compact** (one row per post with a thumbnail, money, progress, time left, comments and
    Support) and **Grid**. Every post has a **⋯ menu**: save (a Saved tab on one's profile), hide
    (with Undo), not interested in this creator, copy link, share the Blink, report (to a list only
    the moderator wallet can open). All stored per wallet on the server and covered by API tests.
    The network is named only where it matters (the wallet panel, the faucet, "Test USDC"), from one
    cluster constant, so a mainnet build shows no devnet marks.
  - **A story editor** in place of the story form: a full-screen 9:16 canvas with a photo or video
    (or the camera), or words on the Solana gradient; text typed right on the canvas in four styles,
    nine colours, three backings and three alignments; stickers (Support a post, Mention, Link,
    Supporters only, time, date, emoji); drag with one finger, pinch and turn with two, centre lines
    that pull a layer in, a trash to drop it on, undo, and a corner handle and the wheel on a computer.
    A photo is baked into one picture with its text drawn in; the stickers stay tappable layers, and a
    video keeps every layer over it. A locked story's layers are gated exactly like its media.
  - **Search** for fundraisers (title and description) and for people (@username and name), from the
    feed: the query is in the address, works with the kind filter, the order and every view, marks
    what matched, and treats "Собака" and "собака", "ё" and "е" alike. The server compares folded
    copies with a parameterised LIKE whose own characters (`%`, `_`) are escaped.
  - **Streamer mode** (Settings, or Shift+S) for showing the app on a stream: names, @usernames,
    avatars, wallet addresses, balances, amounts, bios, links, Explorer links and post or story
    pictures are replaced by neutral stand-ins ("Creator #2", "$•••"), not blurred, and the tab title
    stays "Vouch". Links to profiles and posts carry random pseudonyms (`/s/<token>`) that only the
    browser that asked for them can open (a secret in an HTTP-only cookie, its hash on the server),
    for at most a day; reload and the back button still work. A development scanner checks every
    screen for leftover addresses, handles and amounts.
  - Cloud deployment, testing on real phones and wallets, the demo video. _Updated at submission._

- **After the hackathon (from 3 December 2026):** the version submitted to Dev3pack is commit
  [`677deb7`](https://github.com/bobxx22/vouch/tree/677deb7). Since then, only this README, the demo
  video and bug fixes: a new introduction, the shorter live address in the docs, a new demo video (4 December), and
  the 30-second tour no longer offers a supporter-only story when none is live. The program is unchanged.

Nothing from earlier projects was reused: the repository starts from an empty `anchor init` and
`create-next-app`, and the Android app from the Solana Mobile template named above.

## Roadmap

- Mainnet with real USDC, after an external audit of the program.
- A panel of arbiters with stake instead of a single configured wallet.
- KYC and limits for large raises.
- **Trader pools**: supporters fund a trader's strategy through a vault (built on Drift Vaults), with the same
  bond-and-reputation mechanics.
- Packaging for the Solana dApp Store (the app is already an installable PWA with Mobile Wallet Adapter).
- Notifications for deadlines, proofs and disputes.

## Team

Built by [@bobxx22](https://github.com/bobxx22).

## License

[MIT](LICENSE). The VRF program binary under `programs/vouch/tests/fixtures/` is a test fixture copied from
devnet and remains under its own license; see the note in that folder.
