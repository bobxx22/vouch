# Architecture

How Vouch works, in plain language: what lives on-chain, what does not, where the money sits at every
moment, how the wheel is fair, and how supporter-only stories are gated.

- [The split](#the-split)
- [Accounts](#accounts)
- [Instructions](#instructions)
- [Money flows](#money-flows)
- [The wheel and the VRF](#the-wheel-and-the-vrf)
- [Supporter-only stories](#supporter-only-stories)
- [Reputation on a profile](#reputation-on-a-profile)
- [Settings, notifications and safety](#settings-notifications-and-safety)
- [Sign-in, content and proofs](#sign-in-content-and-proofs)
- [Your data: download and delete](#your-data-download-and-delete)
- [Preferences](#preferences)
- [Languages](#languages)
- [Blinks](#blinks)
- [Solana Pay](#solana-pay)
- [Live updates](#live-updates)
- [Android app](#android-app)
- [Security notes](#security-notes)
- [Known limits](#known-limits)

## The split

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js app<br/>wallet signs every payment]
  end
  subgraph Server["Next.js server (route handlers)"]
    API[API: sessions, content,<br/>stories, Blinks, RPC proxy]
  end
  subgraph Solana["Solana devnet"]
    P[Vouch program]
    V[(Escrow vaults<br/>one per post)]
    VRF[MagicBlock VRF program<br/>+ oracle]
  end
  DB[(Postgres<br/>text, follows, stories)]
  ST[(File storage<br/>public + private)]

  UI -- transactions --> P
  UI -- JSON --> API
  API -- reads accounts --> P
  API --> DB
  API --> ST
  P -- token CPI --> V
  P -- request randomness --> VRF
  VRF -- verified callback --> P
```

**On-chain (the source of truth):** who owns which username, every post and its state, every dollar in
escrow, who contributed how much, lifetime support per (creator, supporter), the creator's bond, the proof
hash, votes, disputes, the VRF output and the auction result, reputation counters.

**Off-chain (convenience, never money):** descriptions and pictures, bios, follows, likes, comments,
stories, the proof file itself. The database can be wiped and nobody loses a cent; the feed is rebuilt from
program accounts.

The server holds no user keys and never moves user funds. It signs only one kind of transaction with its own
key: the devnet faucet.

## Accounts

All program accounts are PDAs of the Vouch program. Amounts are in base units of the configured mint (USDC
has 6 decimals).

| Account | Seeds | What it holds |
|---|---|---|
| `GlobalConfig` | `["config"]` | admin, arbiter, the accepted mint, pause flag, faucet settings. On devnet it is also the mint authority of the test token. |
| `Profile` | `["profile", wallet]` | username, number of posts, reputation counters: total received, tips, asks funded, promises kept and broken, auctions held. |
| `UsernameRecord` | `["username", name]` | owner of the name. The account existing is what makes a username unique. |
| `Post` | `["post", creator, post_id]` | kind (ask, promise, auction), status, goal, raised / claimed / refunded amounts, deadline, hash of the off-chain content, and for promises: bond, delivery deadline, proof hash, review window, approvals, dispute. |
| Vault | `["vault", post]` | an SPL token account owned by the post PDA. **This is the escrow**: only the program can move tokens out, and only along the rules below. |
| `Auction` | `["auction", post]` | mode, options with amounts and backer counts, and after settlement the 32-byte VRF output, the winner and the elimination order. |
| `Contribution` | `["contribution", post, supporter]` | how much this supporter has in this post, and whether they approved the proof. Closed on refund. |
| `SupporterStats` | `["supporter", creator, supporter]` | lifetime support from one wallet to one creator. Contributions and tips add to it, refunds subtract. Stories are gated on this number. |
| `FaucetReceipt` | `["faucet", wallet]` | last claim time, for the devnet faucet cooldown. |

`post_id` is the creator's running post counter, so post addresses can be derived without an index.

## Instructions

Names start with who may call them.

| Instruction | Who | What it does |
|---|---|---|
| `admin_initialize_config` | program upgrade authority | one-time setup: admin, arbiter, mint |
| `admin_update_config` | admin | change arbiter, pause, faucet settings |
| `public_claim_faucet` | anyone | mint test tokens to a wallet (devnet), with a per-wallet cooldown |
| `user_create_profile` | any wallet | create the profile and reserve the username |
| `creator_create_ask` / `_promise` / `_auction` | profile owner | create a post and its vault; a promise also moves the bond into the vault |
| `creator_add_option` | creator | add an option to an open auction |
| `supporter_contribute` | anyone but the creator | move tokens into the vault; for auctions, add weight to an option (or introduce a new one if the creator allows it) |
| `supporter_tip_creator` | anyone but the creator | send tokens straight to the creator's wallet and count them as support |
| `creator_claim` | creator | take what the post's state entitles them to |
| `public_refund_supporter` | anyone, for a given supporter | return a contribution (and a share of a slashed bond) to that supporter |
| `creator_cancel_post` | creator | cancel and open refunds |
| `creator_submit_proof` | creator | record the SHA-256 of the proof, open the review window |
| `supporter_approve_proof` | supporter of the post | vote that the promise was kept, weighted by contribution |
| `supporter_dispute_proof` | supporter of the post | freeze the payout for the arbiter |
| `arbiter_resolve_dispute` | arbiter | rule for the creator or for the supporters |
| `creator_spin_wheel` | creator | freeze the auction and request randomness from the VRF |
| `vrf_settle_auction` | the VRF program only | receive verified randomness and compute the result |
| `creator_settle_auction` | creator | finish an auction that needs no randomness |
| `public_sync_post` | anyone | write a due time-based transition to the account |

### Time without a keeper

Posts change state with time: a deadline passes, a review window ends. There is no bot. Every instruction
starts by calling `Post::sync(now)`, which applies all transitions that are already due, and then acts on the
result. The web app applies the same function to what it reads, so the screen shows the state the program
would act on. Every non-final state has a time-out that ends in either a payout or refunds, so escrowed
money cannot get stuck, whoever disappears.

## Money flows

Tokens only ever move between a user's token account and the post's vault, in these instructions:
`supporter_contribute` (in), `creator_create_promise` (bond in), `creator_claim` (out to the creator),
`public_refund_supporter` (out to the supporter). Tips never touch a vault.

### Ask

```mermaid
stateDiagram-v2
  [*] --> Active
  Active --> Succeeded: deadline, keep-what-you-raise
  Active --> Succeeded: deadline, goal reached
  Active --> Failed: deadline, all-or-nothing, goal missed
  Active --> Cancelled: creator cancels (nothing claimed yet)
  Active --> Paid: all-or-nothing, goal reached, creator claims
  Succeeded --> Paid: creator claims
  Failed --> [*]: supporters refund themselves
  Cancelled --> [*]: supporters refund themselves
```

- **Keep what you raise:** the creator may claim whatever is in the vault at any time. No refunds, and the
  app says so before every contribution.
- **All or nothing:** nothing can be claimed until the goal is reached. If the deadline passes below the
  goal, each supporter takes their own money back.

### Promise

```mermaid
stateDiagram-v2
  [*] --> Active: creator locks a bond
  Active --> Delivering: deadline, goal reached
  Active --> Failed: deadline, goal missed (bond returns)
  Active --> Cancelled: creator cancels before the goal (bond returns)
  Delivering --> InReview: creator submits proof hash
  Delivering --> Failed: delivery deadline missed (bond slashed)
  Active --> InReview: funded early, creator submits proof
  InReview --> Succeeded: approved
  InReview --> Disputed: any supporter disputes
  Disputed --> Succeeded: arbiter rules for the creator
  Disputed --> Failed: arbiter rules for supporters (bond slashed)
  Disputed --> Failed: no ruling in 14 days (no slash)
  Succeeded --> Paid: creator claims escrow + bond
  Failed --> [*]: supporters refund (+ bond share if slashed)
```

- The **bond** (at least 10% of the goal) is the creator's own money, locked in the same vault.
- The proof file lives off-chain; its **SHA-256 is written on-chain**, and the post page lets anyone hash the
  file in the browser and compare.
- **Approval rule:** everyone approved → paid at once. A majority by contributed amount approved → paid after
  half of the review window (so a creator cannot fund their own majority and cash out instantly). Nobody
  objected by the end of the window → approved by silence.
- The **review window** is chosen by the creator (one minute to 30 days). Because silence approves, the app
  shows it to supporters before they fund: in the money rule of the contribution sheet, in the Blink, and in
  the promise timeline, with a caution when it is shorter than a day.
- **Dispute:** one supporter is enough to freeze the payout. The arbiter (a wallet in the config) rules. If the
  creator loses, supporters get everything back plus the bond, split pro rata. An arbiter who never rules
  cannot lock funds: after 14 days the promise unwinds without a slash.
- Giving up after the goal is reached, or missing the delivery deadline, slashes the bond the same way.

### Auction

```mermaid
stateDiagram-v2
  [*] --> Active
  Active --> Spinning: creator requests the wheel
  Spinning --> Succeeded: VRF callback computes the result
  Active --> Succeeded: creator settles (top-wins, or one backed option)
  Active --> Cancelled: creator cancels before the wheel
  Active --> Failed: abandoned for 7 days after the deadline
  Spinning --> Failed: no result 7 days after the first request
  Succeeded --> Paid: creator claims the pot
  Cancelled --> [*]: backers refund themselves
  Failed --> [*]: backers refund themselves
```

An auction is a **paid vote, not a bet**. Backers add weight to an option; all of the money goes to the
creator. There is no instruction that pays a backer anything that depends on the random result: the only way
tokens return to a backer is a refund of exactly what they put in, when the auction is cancelled or abandoned.

## The wheel and the VRF

Three ways an auction ends:

| Mode | Rule |
|---|---|
| Elimination wheel | Rounds. Each round one option is knocked out; the chance to be knocked out is **inversely** proportional to the option's amount (weight `2^60 / amount`). The last one standing wins. |
| Single spin | One draw; the chance to win is proportional to the option's amount. |
| Top option wins | No randomness: the largest amount wins, ties go to the earlier option. |

**Where the randomness comes from.** `creator_spin_wheel` makes a CPI to the MagicBlock VRF program and
freezes the auction (`Spinning`): from this moment no contribution, option or cancellation is accepted. An
oracle produces a verifiable random value; the VRF program checks the proof **on-chain** and then calls our
`vrf_settle_auction` with the 32 random bytes. That callback only accepts one signer: a PDA that only the VRF
program can sign with, derived for our program. So the result cannot be supplied by the creator, by us, or by
anyone who is not the VRF program after a verified proof. If the oracle does not answer, the creator can
request again after 150 seconds. Asking again never moves the moment refunds open: seven days after the
**first** request the auction becomes refundable, and an answer that arrives later is rejected. A silent
oracle can therefore delay an auction, but nobody can use it to keep backers' money locked.

**How the bytes become a result.** Entirely inside the program:

```
draw(n)   = low 128 bits of sha256(randomness || n)   // n = round number
target    = draw(n) mod total_weight_of_remaining_options
picked    = the option whose cumulative weight interval contains target
```

The program stores the randomness, the winner and the elimination order in the `Auction` account.

**What the browser does.** It never picks anything. It reads the stored randomness and amounts, runs the same
function (ported to TypeScript and checked against test vectors printed by the Rust code), and animates the
wheel so that the pointer lands exactly on `target / total_weight` of each round. If its own result ever
differed from the stored winner, the page would say so instead of showing "verified". Anyone can repeat the
check from the account data alone.

## Supporter-only stories

A creator can post a story for everyone, for followers, for backers of one post, or for supporters whose
**lifetime support reaches a threshold** ("$5+").

```mermaid
sequenceDiagram
  participant V as Viewer's browser
  participant S as Server
  participant C as Chain
  participant F as Private storage
  V->>S: list stories of creator (session cookie)
  S->>C: read SupporterStats(creator, viewer)
  C-->>S: total = $2
  S-->>V: story is locked: blurred preview only, no media link
  V->>C: tip $3 (wallet signs)
  V->>S: list stories again
  S->>C: read SupporterStats(creator, viewer)
  C-->>S: total = $5
  S->>F: create signed link (5 minutes)
  S-->>V: story unlocked + link
```

- The number checked is `SupporterStats.total_amount`, written only by the program in `supporter_contribute`
  and `supporter_tip_creator` (and reduced by refunds). The server reads it fresh for every request; nothing
  the browser says can raise it.
- Story media is always uploaded to **private** storage, whatever the audience. A viewer without access
  receives a ~1 KB blurred thumbnail that the creator's browser produced, and no link at all.
- The server knows who the viewer is from the sign-in session. Switching the connected wallet ends the old
  session immediately.

### What lies on a story

Stories are made in a full-screen editor. What it produces depends on the background:

| Background | Stored as | Layers kept as data |
|---|---|---|
| Photo, or words on a gradient | one 1080 x 1920 JPEG with the text, emoji and clock drawn in | only the stickers that react to a tap: Support (opens the contribution sheet of one of the creator's posts), Mention (opens a profile), Link (opens a web page), the Supporters badge |
| Video | the original file | every layer, plus the framing (zoom and offset) |

Layers are JSON in `stories.overlay`, with positions as fractions of the 9:16 frame, so they land in the
same place on every screen. The API checks each one (kind, palette, fonts, bounds, at most 24, web links
only, Support only for the creator's own posts, Mention only for a username that exists). The overlay
follows the media's rule: a viewer who may not open the story receives neither, and the blurred preview
is made from the finished picture at 20 pixels across, too small to read any text from it.

## Reputation on a profile

A profile shows one small line under the name: money received, followers, and two reputation
figures. Every figure opens an explanation (a popover on a computer, a bottom sheet on a phone):
what it is, how it is counted, and where it comes from, with a link to the `Profile` account on
Solana Explorer for the on-chain ones.

| Figure | Formula | Source |
|---|---|---|
| Received | `total_received`: every payout from escrow (`creator_claim`) plus every tip | `Profile` account |
| Followers | rows in `follows` with this wallet as followee | database (free, undoable, not worth a transaction) |
| **Reliability** | `promises_kept / (promises_kept + promises_broken)`, rounded to a whole percent, shown with "k of n promises kept". With no judged promise it reads **New**, not 0% | `Profile` account |
| **Track record** | `asks_funded + promises_kept + auctions_held`: campaigns carried through to a payout, with the split in the explanation | `Profile` account |

The program writes the counters, once per post, when the outcome is final: `asks_funded` at the
first payout of an ask, `promises_kept` when a promise is paid out after its proof was accepted,
`auctions_held` when an auction is paid out, `promises_broken` when a bond is slashed (a missed
delivery, giving up after funding, or a ruling for the supporters). Open posts do not move
either figure. The two formulas live in `app/src/lib/shared/reputation.ts`; anyone can recompute
them from the account.

## Settings, notifications and safety

`/settings` is a page with one address per section (`/settings/account`, `/settings/notifications`,
...). On a computer the sections are listed on the left and the open one is on the right; on a
phone `/settings` is the list and each section is a page with a way back. A search over the
labels of every setting leads to its row and marks it. Only sections that work are listed
(`SETTINGS_SECTIONS` in `app/src/lib/shared/settings.ts`).

### Notifications

```mermaid
sequenceDiagram
  participant B as Browser
  participant C as Chain
  participant S as Server
  participant D as Database
  B->>C: transaction (contribute, tip, proof, vote, spin...)
  C-->>B: confirmed, signature
  B->>S: POST /api/notifications/tx {signature}
  S->>C: getTransaction(signature)
  C-->>S: logs with the program's events
  S->>D: one row per person concerned (deduplicated)
  B->>S: GET /api/notifications/count (every 30 s)
```

- **Money and on-chain progress** (a contribution, a tip, a proof, an approval, a dispute, a
  ruling, a spin) are read back from the chain. The browser only reports the signature of a
  transaction it sent; the server fetches that transaction and decodes the program's own events
  from its logs, walking the log as a call stack so that only lines printed by the Vouch program
  count (`app/src/lib/shared/vouch-events.ts`). A failed transaction changes nothing and notifies
  nobody; reporting a signature twice changes nothing either (`dedupe` per recipient and event).
- **A wheel that stops** is settled by the VRF oracle's own transaction, which no client of ours
  sends; the first read of a settled auction notifies its creator and backers, once.
- **Off-chain events** (a comment, a new follower, a new story) are written by the route that
  makes them, after the answer has gone out (`later()` in `lib/server/api.ts`).
- Nobody is notified about their own action, about someone they blocked, about a kind they
  switched off, or while their account is closed. The same rules filter the inbox when it is read.

### Your activity

Payments come from the chain: the wallet's latest 50 signatures, each transaction decoded the same
way as above, with a link to Explorer. Comments, likes, follows and stories come from the database
and can be removed one by one.

### Blocking and closing an account

- **Blocking** is off-chain and silent: it ends the follows between the two wallets, refuses
  follows and comments from the blocked one, and hides its posts, comments, stories and
  notifications from the one who blocked. Tips and contributions are transactions; the program
  cannot refuse them and the app says so.
- **Closing an account** deletes the off-chain data (the same as "Delete my data") and lists the
  wallet in `closed_accounts`: its profile and posts leave the feed, the search and the story row,
  and it cannot write off-chain until it reopens. The username, posts, contributions, tips and
  reputation stay on-chain; post pages stay reachable, because supporters may need them to take
  refunds.

## Sign-in, content and proofs

- **Sign-in:** the server issues a nonce, the wallet signs a readable message ("Sign in to Vouch… it is free
  and sends no transaction"), the server rebuilds the exact message and verifies the ed25519 signature, then
  sets an HTTP-only session cookie. No passwords, no email.
- **Post content:** the description and media list are hashed (`sha256` of a canonical JSON). The creator's
  transaction commits to that hash, and the server files the content under it. Content can therefore not be
  attached to a post whose creator did not sign for it, or changed afterwards.
- **Proofs** work the same way: the file's hash goes on-chain, the file goes to storage.
- **RPC key:** the browser talks to `/api/rpc`, a proxy with a method allow-list, so the keyed RPC endpoint is
  never in the client bundle.
- **Confirmations:** a transaction is signed by the wallet, sent through that proxy and confirmed by polling
  its status over HTTP, re-broadcasting until the blockhash expires. The server faucet and the scripts use
  the same helper. No payment depends on a WebSocket subscription staying alive, and every wait ends: with a
  confirmation, with the program's error, or with "expired, nothing was charged".

## Your data: download and delete

Settings has two actions for the signed-in wallet, both served by `/api/me/data`:

- **Download** (`GET`) returns one JSON file with every row the database holds under that wallet: profile
  details, follows in both directions, likes, comments, stories, story views, uploaded files (with links;
  the ones to private files expire after an hour), the content of its posts, proofs, dispute notes and the
  faucet's grant log.
- **Delete** (`DELETE`) removes the off-chain part for good: display name, bio, avatar and links, comments,
  likes, the list of wallets it follows, stories with their media, its story views, the accounts it
  blocked, and its notifications. The person types
  their @username first, and the server checks that against the chain as well.

Neither handler takes a wallet from the request. The only wallet they can act on is the one the session
cookie was issued for, after a signature by that wallet; the tests sign in with real keypairs and check that
another wallet's rows and files stay untouched.

What deletion does **not** touch, and the app says so before the button:

- **Anything on-chain.** The username, posts, contributions, tips and reputation counters are program
  accounts. The program has no instruction that erases them, so nobody can, including the operator.
- **The readable half of on-chain commitments.** Descriptions and pictures of posts, proofs and dispute
  notes stay, because the wallet committed to their hashes in a transaction and supporters or the arbiter
  may still need exactly those files.
- **Other people's choices** (who follows this wallet) and the faucet's grant log (its limits would reset).

Files are removed from storage before the rows that point to them, in that order on purpose: if storage
fails, nothing has been forgotten and the request can be repeated. The rows then go in a single statement.

## Preferences

Layout and comfort settings (collapsed rail, reduced motion, feed layout, wheel sound, language, theme)
belong to a browser, not to a wallet. They are one JSON value in `localStorage`, validated against an allow-list, and never reach
the server. Because the page shell is prerendered without knowing the visitor, a few lines of script in the
document head copy the settings CSS depends on onto `<html>` before the first paint, so a collapsed rail is
collapsed from the first frame. "Reduce motion" follows the system unless it is switched on or off in
Settings; CSS and components read the same answer.

The **Dimmed** theme is the same palette with the surfaces and greys one step lighter. Every surface in the
app is a token (`--color-bg`, `--color-section`, `--color-elev…`), including the scrims, the wheel's rim and
hub and the browser's own theme colour, so the theme is ten variable overrides under
`html[data-theme="dimmed"]` and nothing else. Brand colours, the gradient, the shapes and the type do not
change. The visual rules themselves (colour, type, shape, where the gradient may appear) are in
[design-system.md](design-system.md).

## Streamer mode

A switch for showing the app on a stream (Settings, or Shift+S). It changes what this browser shows,
never what the server stores.

- **Nothing that identifies an account is rendered.** Names and usernames become "You" or a stand-in
  that stays the same for the same wallet ("Creator #2"); avatars become a neutral disc; addresses,
  balances and amounts become `•••`; bios, profile links, Explorer links, signatures, share links and
  post or story pictures are left out. Post content stays, with addresses, @handles and amounts inside
  it masked. One component (`Sensitive`) and the formatting helpers carry the rule.
- **The address bar.** Links to profiles and posts point to `/s/<token>`, a random 17-character token.
  The server keeps which page it stands for, bound to a secret that only this browser holds (an
  HTTP-only cookie; the database keeps its hash). The page `/s/[token]` resolves it on the server and
  renders the profile or post under the pseudonym, so reloads and the back button work. A token that
  does not open, for whatever reason, gets the same neutral page. Turning the mode off deletes every
  token of the browser.
- **Before the first paint.** The start-up script applies the saved choice and keeps the page hidden
  until masking is active, and it keeps the tab title and link-preview tags neutral as they stream in.

## Languages

The interface speaks English and Russian. Each language is one file in `app/src/lib/i18n`:

- **English is the source and the type.** `en.tsx` is a plain object; its shape is the type every other
  dictionary must match, so a missing or misspelled entry is a compile error, not a blank label.
- **Sentences with values are functions.** `(count) => ...` keeps word order and plural forms inside
  the language file. Russian needs three plural forms (1 взнос, 2 взноса, 5 взносов), chosen with
  `Intl.PluralRules`.
- **Numbers and dates follow the language** (`$1,250` and `$1 250`, `3d 4h` and `3 д 4 ч`). The dollar
  sign stays in front in both. Amount fields accept a decimal comma, because that is the only
  separator a Russian numeric keypad has.
- **The server stays language-free.** It answers errors in English sentences; the Russian dictionary
  maps them by their text, and a test reads the server's source and fails if a sentence has no
  translation. Blinks and link previews are for other apps and stay in English.

English is in the main bundle; Russian is a separate chunk that is downloaded when chosen. The choice is
a browser preference. Since the page shell is prerendered in English, the start-up script marks the page
as pending for someone who chose Russian, CSS keeps it out of sight, and the app lifts the mark as soon as
the dictionary is in place (a timer lifts it regardless after four seconds). The result is a moment of
dark background instead of English text flashing by.

One typeface serves both languages: Geist has Latin and Cyrillic in the same design, and Geist Mono (labels,
addresses, hashes) does too, so Russian and Ukrainian text looks like the English next to it. Only the Latin
file is preloaded. The stylesheet lists the Cyrillic one with its character range, and a browser downloads
it when a page actually shows those letters.

Adding a language is one new dictionary file, one entry in the list of languages, and its name.

## Blinks

Every post and every profile is also a [Solana Action](https://solana.com/developers/guides/advanced/actions):

- `GET /api/actions/contribute/<post>` and `GET /api/actions/tip/<username>` describe the action (title,
  picture, buttons, the escrow rule in one sentence).
- `POST` with `{ "account": "<wallet>" }` returns an **unsigned** transaction built by the same instruction
  builders the app uses. The wallet that pressed the button signs it; the server signs nothing.
- `/actions.json` maps `/p/*` and `/u/*` pages to their actions, so a pasted link can be unfurled into buttons.

## Solana Pay

"Pay with phone" on an open post or a profile shows a Solana Pay **transaction request**: a QR with
`solana:<percent-encoded https link>` (`app/src/lib/shared/solana-pay.ts`). A wallet app that scans it
sends GET to the link (label and icon) and POST `{ "account": "<wallet>" }`, and receives a base64
transaction to sign. The link is the post's or the profile's Blink endpoint
(`/api/actions/contribute/<post>?amount=5[&option=n]`, `/api/actions/tip/<username>?amount=5`), which
already answers that shape, so the transaction is built by the same instruction builders as the app:
`supporter_contribute` (escrow, and the option's weight in an auction) or `supporter_tip_creator`. The
payment therefore counts in `SupporterStats` and can unlock supporter-only stories like any other.

## Live updates

Supabase Realtime **Broadcast**, never `postgres_changes`: after a confirmed action (a reported
transaction read back from the chain, a comment, a new notification) the server posts a hint to
`/realtime/v1/api/broadcast` with the service key, on public channels: `vouch:post:<address>` (money,
comment, status), `vouch:feed` (money anywhere), `vouch:wallet:<address>` (notification). The browser
listens with the anonymous key and refetches the queries the hint names (the post, its supporters and
comments; the feed and the live column, at most every 4 s; the bell). A hint carries no data. Without the
public Supabase keys (local development) the client does not connect and the pages keep refetching
periodically.

## Android app

`mobile/` is a native Android client (Expo and React Native, from the official Solana Mobile template).
It is a second front end to the same program and the same API; it adds no server and no on-chain code.

```mermaid
flowchart LR
  subgraph Phone
    A[Vouch app<br/>React Native]
    W[Wallet app<br/>Phantom, Solflare, Seeker]
  end
  API[Vouch API<br/>feed, profiles, faucet, RPC proxy]
  C[Solana devnet<br/>Vouch program]

  A -- JSON, read only --> API
  A -- "sign this (Mobile Wallet Adapter)" --> W
  W -- signed transaction --> A
  A -- send, poll status --> API
  API -- RPC --> C
```

- **Reading.** Posts, profiles and supporters come from the same JSON routes the browser uses. The phone
  holds no session: everything it shows is public chain data joined with public content.
- **Paying.** `supporter_contribute` and `supporter_tip_creator` are built on the phone with the generated
  client. The program-derived addresses (config, vault, contribution, supporter stats, the auction, token
  accounts) are computed there too, with the app's own SHA-256, and tests hold them to Solana Kit's
  derivation.
- **Signing.** The app never holds a key. Through Seeker Connect (Mobile Wallet Adapter) it asks the wallet
  app on the phone to authorize once on `solana:devnet`, then hands it each transaction. When the wallet
  can sign without sending, the app broadcasts the signed bytes itself and polls the signature status; a
  wallet that only signs-and-sends does the broadcast and the app only watches.
- **Before the wallet opens** the transaction is simulated, so the program's refusals ("you cannot support
  your own post", an empty wallet) are sentences in the payment sheet rather than failed transactions.
- **The wheel.** The page of a settled wheel auction replays it: the same `draw(n)` as in
  [The wheel and the VRF](#the-wheel-and-the-vrf), run on the phone over the randomness stored in the
  `Auction` account, compared with the stored winner and knock-out order.
- **The faucet** button calls the web app's sponsored faucet, so a new wallet has test USDC and SOL for
  fees within seconds.

What it does not do: create posts, claim, refund, review promises, spin a wheel, show stories. Those are
on the web app.

## Security notes

Program:

- Every account is checked by seeds and canonical bump; ownership and types by Anchor; `has_one` for the
  creator; the callback by the VRF identity signer; the mint by address against the config.
- All arithmetic is checked; the release profile keeps overflow checks on.
- Double spending is prevented structurally: a refund closes the `Contribution` account, a claim moves a
  running `claimed_amount`, the bond has `bond_returned` / `bond_slashed` flags.
- Refunds are permissionless but can only pay the supporter's own token account, and the rent of the closed
  account returns to the supporter.
- A creator cannot back their own post or tip themselves, so support totals cannot be self-inflated.
- Only classic SPL Token mints are accepted (what USDC uses), which keeps Token-2022 extensions (transfer
  fees, hooks, permanent delegates) out of the escrow.
- 60 tests (unit tests of the wheel math and state machine, plus integration tests in LiteSVM that run the
  compiled program together with the real SPL Token and VRF programs).

Web:

- Session cookies are HTTP-only and `SameSite=Lax`; state-changing routes also check the `Origin` header
  (an unparsable origin counts as foreign). A sign-in nonce is accepted once: the server records it, so a
  captured signature cannot open a second session.
- Uploads are declared first (type and size allow-list), bound to the uploader's wallet, and private files are
  only served through short-lived signed links. In the cloud the storage buckets enforce the same size and
  type limits.
- The database has row level security enabled with no policies, so a leaked public key of the database
  project cannot read or write anything; all access goes through the server after a wallet session check.
- Blink endpoints are open by design (the Actions spec requires CORS `*`); they never touch a session and only
  return unsigned transactions.
- The RPC proxy forwards an allow-list of methods, refuses browsers on other origins and budgets calls per
  client; the JSON API has a coarse per-address ceiling as well. The sponsored faucet is budgeted per caller
  and per day in the database, so one script cannot empty it for everyone else. All per-address limits are
  sized for a venue or a mobile carrier where many people share one address.
- Profile links must be `http(s)`; responses carry `X-Frame-Options: DENY` and `frame-ancestors 'none'`, so
  the app cannot be framed by another site.
- Session cookies are signed with a pinned algorithm and an audience that separates them from sign-in nonces.
- The data download refuses requests that another site triggered (`Sec-Fetch-Site`), and the deletion needs
  the same origin, the session and the typed confirmation.

## Known limits

- **Devnet only.** The token is a test mint with a faucet. The program takes the mint from its config, so
  pointing it at real USDC is configuration, but a mainnet launch needs an audit first.
- **One arbiter.** Disputes are decided by a single configured wallet. It cannot take funds (only choose
  between "pay the creator" and "refund supporters"), but it is a trusted role. The roadmap replaces it with a
  panel.
- **Proof quality is a human judgment.** The chain proves which file was submitted and who approved it, not
  that the marathon was actually run.
- **Off-chain content is hosted by the app.** Hashes make tampering detectable; they do not make the content
  permanent.
- **"Received" can be self-funded.** A creator cannot back their own post from the same wallet, but nothing
  stops a second wallet. The numbers that carry weight are the ones that cost something to fake: bonds at
  risk, promises kept and broken. A protocol fee would make wash support expensive; there is none on devnet.
- **Rate limits are per server instance** except for the faucet. A production deployment would put them in a
  shared store.
- **A slashed bond can be diluted.** Shares of a slashed bond are pro rata, so a creator who funds their own
  promise from a second wallet before the funding deadline gets part of the bond back. Supporters always
  recover their full contribution; what shrinks is the extra they receive.
- **A dispute relies on the arbiter showing up.** If no ruling comes in 14 days the promise unwinds without a
  slash, which protects funds but lets a bad-faith dispute cost an honest creator the payout.
- **No full Content-Security-Policy yet.** Scripts are not restricted by origin; only framing, plugins and
  `<base>` are locked down.
- **The demo wallet** built into the app is for trying things out with test tokens. Its keys live in the
  browser's storage.
