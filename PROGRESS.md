# Progress journal

Working log for the Dev3pack Global Hackathon build (27–29 Nov 2026). Updated after every finished step so work
can resume after an interruption: read this file first, then `git status` and `git log -5`.

## Status

- **Current phase:** 5 — everything is built and verified locally on devnet; the work of 28 Nov is
  committed but not pushed yet; what is left needs accounts (Vercel, Supabase) and a phone.
- **28 Nov, evening: second design pass, merged into `main`.** Two variants were explored on
  separate branches (`design-855a9`, `design-0d99a1`) and combined: the feed cards and one colour per
  kind of post from the first; from the second, the introduction (claim, how the money works, the
  three kinds as shortcuts, over shader artwork with a CSS fallback) and the stat-led profile. The
  introduction and the 30-second tour are now two separate cards. The auction wheel and the Create
  button stay as they were. A supporter-only story that opens on screen gets a short flash of light.
  `typecheck`, `lint`, `test` (182) and `build` pass; no element past the window edge at 375 px.
- **28 Nov, 11:45 UTC: new priorities** (hard stop 20:00 UTC, submission 29 Nov 07:00 UTC). Done and
  pushed: the feed without swipes (Cards that fit the window, Compact rows, Grid; a ⋯ menu with
  save / hide / mute / copy / Blink / report and a moderator list), no devnet marks outside the
  wallet panel, faucet and "Test USDC"; the right column on wide screens (profile checklist, live
  on-chain money, ending soon, who to follow); the 30-second tour card; production seeded
  (avatars, 17 posts, five of them with generated pictures at every stage, stories); Solana Pay QR
  codes (checked on production like a wallet does: GET label/icon, POST transaction, simulation
  succeeds); Supabase Realtime Broadcast (checked on production: a reported transaction made the open
  post refetch in under 0.3 s). Production fixes found on the way: JSON parameters double-encoded by
  the Postgres driver, a deadlock of concurrent cold starts on the schema, the pooler's connection
  limit. 182 tests.
- **28 Nov, 12:45 UTC: Grid "…" fixed.** The menu button of a grid tile hung under the tile (its
  wrapper forced `relative` over the `absolute` it was given), which also made the cell taller than
  the card. Now it sits in the tile's top-right corner in line with the tags (shown on hover or
  keyboard focus with a mouse, always on touch screens), the cell is exactly the card, and the
  dropdown of every view is drawn at the end of the page and placed against its button inside the
  content area and the window (flips above near the bottom, follows scrolling). Keyboard: Enter opens
  with the first item focused, arrows / Home / End move, Esc closes back to the button, Tab moves on.
- **Earlier on 28 Nov (afternoon): settings page and profile reputation.** Done and committed:
  `/settings` with sections, search and phone subpages (replaces the settings sheet); the profile's
  reputation line (received, followers, reliability, track record, each with an explanation);
  Your activity (on-chain payments + removable comments, likes, follows, stories); closing the
  account; Help and about; blocking with a list in Privacy and safety; notifications (bell, inbox,
  switches; on-chain events read back from confirmed transactions). 175 tests.
  **Cut** from that list (it said to cut from the end): the display currency and the app lock
  (passkey / PIN), when the priorities of 28 Nov, 11:45 UTC arrived (feed fixes, right column,
  the judge path and seed data, Solana Pay, Supabase Realtime; hard stop 20:00 UTC).
- **Built on 28 Nov (morning):** the feed as a list of full cards with cursor pagination (the new
  default; swipe and grid remain), a full-screen story editor (canvas, text, stickers, gestures, baked
  photos, gated JSON layers), search for fundraisers and people, and streamer mode (masked identities,
  pseudonymous links). Decisions 54–72. `pnpm typecheck`, `lint`, `test` (144) and `build` pass.
  Optional editor extras not built: brush drawing, a poll sticker, photo filters.
- **Built during the hackathon so far (27 Nov):** collapsible rail, settings sheet (motion, feed layout,
  wheel sound, wallet and session, download / delete my data), feed grid, wheel sound, English + Russian
  with a language switch, a "Dimmed" theme. Verified in the browser at 1280 px, 375 px and 320 px in both
  languages; `pnpm typecheck`, `lint`, `test` (76) and `build` pass. Pushed on 27 Nov.
- **Visual redesign (27 Nov, late; merged into `main` on 28 Nov, the only look now):** drawn after
  solana.com: black stage, hairline grids, one white pill per screen, mono labels, Geist, round avatars.
  Tokens, shared components and class names only; no logic, API, program or transaction code. Every
  screen checked at 1280 / 375 / 320 px, in both themes and both languages, with worst-case data;
  `pnpm typecheck`, `lint`, `test` (76) and `build` pass. The parallelogram look of 26–27 Nov is gone
  (it stays in the git history). See decisions 47–53 and `docs/design-system.md`.
- **Verified in the browser on devnet (26 Nov):** faucet, username, all three kinds of posts, contributions,
  claim, refund (failed, cancelled, broken promise with bond share), cancel, the whole promise flow (proof with
  hash check, approval, dispute, arbiter ruling), all three auction modes (elimination and single spin against
  the live VRF oracle, top-wins), tips, follows and the Following tab, comments, likes, stories with all gates and
  the unlock-by-tip flow, profile editing, phone-width layout, worst-case data.
- **Checked from the command line:** Blink endpoints (descriptions, unsigned transactions simulate fine on devnet,
  readable errors), link-preview metadata, production build (`pnpm build`) and a smoke test of `next start`.
- **CI:** green on the push of 27 Nov (program build + tests + IDL check, app typecheck + lint + tests +
  build): 60 program tests, 76 app tests. That run covers the fixes from the review pass of 26 Nov (evening)
  and the hackathon work of 27 Nov.
- **Not verified yet (needs things this machine does not have):** real wallets (Phantom, Solflare, Backpack),
  Mobile Wallet Adapter on Android / Seeker, Blinks through dial.to (needs a public URL), Supabase database and
  storage drivers.
- **Submission deadline:** Sunday 29 Nov 2026 (exact UTC hour is shown in the participant dashboard — to confirm).
  Target: everything submitted-ready 6+ hours earlier.

## Product

Working name: **Vouch** (alternatives considered: **Kept**, **Vow**). One constant in the web app + README, cheap to change.

> Support people, not promises. Asks, bonded promises, streamer wheel auctions and supporter-only stories —
> every dollar in escrow, every promise and every spin verifiable on Solana.

## Addresses

| What | Value |
|---|---|
| Cluster | devnet |
| Program ID | `BtDABTrFMY6h2XjnbdcLVLfmTBM9CrCs8Hw6T6L4iCtk` (deployed 26 Nov; upgraded the same evening in slot 526603164: 461,048 bytes in a 471,200-byte account, sha256 `4a7c9bb9…536b`, upgradeable) |
| Deployer / admin | `6v8Wy9TEhfZXzdXVspXYs7bh42N7B7z9jALkz83yxKoC` |
| Test USDC mint | `75UvCoSERRgfJknKe7rMgw4DgsS5fba6dVMh1aEPj3Wc` (6 decimals, mint authority = config PDA, Metaplex metadata) |
| Config PDA | `82vJofMgsiForcmGvXyAw7KMK1t22AXNBVH4aAx3VGp1` (admin = arbiter = deployer; faucet 1,000 USDC / 10 min) |
| Live URL | https://vouch-psi-six.vercel.app (Vercel project `vouch`, root `app`, every push to `main` deploys to production; Supabase Postgres + Storage) |
| Repository | https://github.com/bobxx22/vouch (public, first push 26 Nov) |

Program keypair backup: `~/.config/solana/vouch-program-keypair.json` (never committed).

Demo content created by `pnpm script seed` (keys in `~/.config/solana/vouch-seed-wallets.json`, never committed):

| Creator | Wallet |
|---|---|
| `@nova` (streamer: two wheel auctions, an ask, three stories) | `HQgN6cXPd7zmyKWhBSD5KBn3kwFq8BEbWeX2EpD5YeiA` |
| `@sam` (builder: two promises, an all-or-nothing ask) | `3GZTYhmJqN57rb9GfHFsmnkXPdJZynHae7xue6y4cngU` |
| `@lena` (musician: promise, top-wins auction, ask) | `2yBrRQT6qNQH9hspFayrcoSRsMo1sKPVtJEPcVg7gY9S` |
| `@tomas` (runner: promise, two asks) | `DUAMACJCa9VkmCAh3szeA65MrT32rRfikC8vp1QRf4kN` |

Local demo wallet accounts (derived from `NEXT_PUBLIC_DEMO_WALLET_SEED` in `.env.local`, development only):
Demo 1 `ESezs8zSLVbvQXgw7wmBg22B2WMdydi7985S26sQV4fm` (`@kai`, has finished, broken and cancelled posts on its
profile), Demo 2 `8AHf9wivX4QWM6f5A5r4uHg2VJqSopfJqKhvx9siRB4a`, Demo 3 `FNEna9ouRPCNwgLJos6g7W6chHrHrjNyWMJmbwhbBBxe`.
`pnpm script demo-accounts` prints them. An earlier set of demo accounts (`@maya`) lived only in a browser profile
that is gone; its posts remain on devnet and cannot be claimed.

Stories expire after 24 hours: `pnpm script seed stories` refreshes them (run it on the day of the recording).

## Decisions

1. **Framework: Anchor 1.2.2**, Rust 1.89 (workspace toolchain), Solana CLI 4.3.2, `solana-*` 3.x crates (Anchor default).
2. **VRF: MagicBlock Solana VRF** (`ephemeral-vrf-sdk` 0.20, program `Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz`).
   - Supports Anchor 1.2.x out of the box; RFC 9381 proof is verified on-chain by the VRF program before our callback runs.
   - Callback model: one user transaction ("Spin"), the oracle delivers randomness straight into our program — no second signature.
   - Only our program can create requests that call back into it (requests are signed by our program-identity PDA).
   - Devnet queue is live (callbacks observed minutes before choosing). Considered: ORAO VRF 0.8 (also Anchor 1.2 ready, pull
     model needs a second transaction) and Switchboard On-Demand (heavier client flow). ORAO stays the fallback if the oracle
     misbehaves during testing.
3. **Wheel fairness:** the program stores the 32-byte VRF output and derives every round as `sha256(randomness || round)`.
   The web app replays exactly the same math for the animation and shows a "verified" check — it never generates outcomes.
4. **Money:** a devnet test mint "USDC (devnet)" (6 decimals, classic SPL Token) + on-chain faucet instruction (PDA mint authority,
   per-wallet cooldown). The program stores the mint in its config, so the same code works with real USDC.
5. **Account model:** `GlobalConfig`, `Profile`, `UsernameRecord`, `Post` (+ vault token account owned by the post PDA),
   `Auction` (options + VRF result), `Contribution` (post, supporter), `SupporterStats` (creator, supporter → lifetime total),
   `FaucetReceipt`. Explicit status enum; time-based transitions are evaluated lazily inside instructions.
6. **Off-chain data: embedded Postgres (PGlite) + local media folder during development**, same SQL schema applied to
   Supabase Postgres + Supabase Storage in the cloud. One SQL code path (no ORM), a two-driver storage adapter.
   Reason: no Docker on this machine for `supabase start`, and cloud keys are not available yet; this keeps work unblocked
   and the move to Supabase is configuration only.
7. **On-chain is the source of truth** for money, post state and story gating. The database only holds social data
   (bios, descriptions, media, follows, comments, stories). The feed reads program accounts and joins metadata.
8. **Sessions:** Sign-In With Solana message → server verifies the signature → HTTP-only session cookie. The RPC key stays server-side.
9. **Repository layout:** Anchor workspace at the root (`programs/vouch`), web app in `app/` (generated program client inside it),
   SQL in `db/`, docs in `docs/`.
10. **Lazy state machine.** `Post::sync(now)` applies every due time-based transition (deadline passed, review window over,
    arbiter timeout, abandoned auction) at the start of each instruction, so no keeper bot is needed and escrowed money can
    never get stuck: every non-terminal state has a time-out that ends in either a payout or refunds.
11. **Promise review rule.** Unanimous approval pays out immediately; a majority by contributed amount pays out after half of the
    review window (so a creator cannot self-fund a majority and cash out instantly); silence approves when the window ends;
    any supporter can dispute while in review, which freezes the payout for the arbiter. An arbiter that never rules cannot
    lock funds: after 14 days the promise unwinds without a slash.
12. **Refunds are permissionless.** Tokens can only go to a token account owned by the supporter and the rent of the closed
    contribution account goes to the supporter, so anyone can push a refund on their behalf.
13. **Binary size matters on devnet** (rent is paid per byte and an upgrade needs the same amount again for the buffer).
    Size-optimised build (`opt-level = "z"`), VRF identity derived at compile time, ProgramData parsed by hand: 653 KB → 461 KB.
    The program targets SBPF v3 (Anchor 1.2 default).
14. **Classic SPL Token only** (what USDC uses). Token-2022 mints are out of scope, which removes the whole extension risk
    surface (transfer fees, hooks, permanent delegates) from the escrow.
15. **Built-in demo wallet.** A Wallet Standard wallet with three throw-away devnet accounts kept in the browser, so
    judges can try every role (creator, two supporters) without installing anything. `NEXT_PUBLIC_DEMO_WALLET=off` hides it.
16. **Stories are always stored privately.** Access is decided per request on the server; for supporter-only stories it is a
    fresh read of the on-chain `SupporterStats` total. Locked viewers only ever receive a ~1 KB blurred preview.
    Switching the connected account ends the old session at once, so the server never answers for the previous wallet.
17. **Blinks reuse the app's instruction builders.** `GET` describes the action, `POST` returns an unsigned v0 transaction
    for the caller's wallet (`/api/actions/contribute/[post]`, `/api/actions/tip/[handle]`, `/actions.json`, preview
    cards at `/api/card/*`). They need a public URL, so they are testable end to end only after the deploy.
18. **Serverless fallback.** Without `DATABASE_URL` on Vercel the embedded database lives under the temp folder
    (ephemeral). Good enough for an early live link; Supabase is the real setup.
19. **Arbiter = deployer wallet.** Disputes are ruled from the app with that wallet connected, or with
    `pnpm script resolve-dispute <post> <creator|supporters>`.

20. **Local demo accounts are deterministic.** The preview browser loses its storage between sessions, which orphaned
    the first test accounts. With `NEXT_PUBLIC_DEMO_WALLET_SEED` in `.env.local` the demo wallet derives the same three
    accounts everywhere on this machine. Production builds ignore the variable.
21. **Faucet policy.** SOL top-ups (0.02 SOL when a wallet is under 0.01) do not wait for the 10-minute USDC cooldown,
    because a creator who runs out of rent would otherwise be stuck. Budgets: 4 top-ups per wallet per hour, 6 per caller
    and 3 SOL in total per day (counted in the database, so they hold across server instances).
22. **Rent is quoted from measurements**, not estimates: profile 0.0023 SOL, ask or promise 0.0043, auction 0.0096,
    first contribution 0.0023, first tip 0.0012 (devnet, 26 Nov).
23. **Hardening after a security review of the web app:** web-only profile links, RPC proxy refuses foreign origins and
    budgets calls per client, pinned session token algorithm and audiences, upload size checked before the body is
    read, per-wallet upload / comment / story quotas, a proof cannot be replaced once its hash is on-chain,
    `X-Frame-Options: DENY` + `frame-ancestors 'none'`. No full Content-Security-Policy yet (documented as a limit).
24. **Stress fixtures instead of polluting devnet.** Worst-case data (80-byte unbroken titles, 16 options, nine-figure
    amounts, RTL / CJK names, empty and single-item states) is served by a development-only switch at the API client.
    It found a real break (one unbroken word widened the post page three times over on a phone), now fixed.
25. **Link previews** come from `generateMetadata` reading the chain at request time, with the same card pictures the
    Blinks use (`/api/card/*`).
26. **Confirm by polling, not by WebSocket.** `lib/solana/send.ts` signs through the usual planner, sends the
    transaction and polls its status over HTTP, re-broadcasting until the blockhash expires. The browser, the
    server faucet and every script use it. Waiting on a subscription hung whenever the RPC provider throttled
    the socket (a script once spun until it was killed); polling always ends and needs one endpoint only.
    Server and script clients build v0 messages like the web app.
27. **The refund clock of a spin starts once.** `spin_requested_ts` is the first randomness request and opens
    refunds seven days later; `last_spin_ts` (taken from the reserved bytes, so old accounts keep their layout)
    only rate-limits asking again. The callback applies due transitions first, so a late answer is rejected.
28. **The swipe feed lists only posts that accept money right now.** Funded posts that are in progress
    (delivering, in review, waiting for the wheel) are on the creator's profile, where "Support" is not a dead end.
29. **Supporters see the review window before they fund.** Silence approves a proof, so the window the creator
    picked is part of the money rule (contribution sheet, Blink) and of the promise timeline, with a caution
    under one day.
30. **Per-address limits assume shared addresses.** A venue, an office or a mobile carrier puts many people
    behind one address, so the faucet allows 90 grants and 45 SOL top-ups per address a day (the on-chain USDC
    cooldown and the daily total, `FAUCET_DAILY_SOL`, still apply), the RPC proxy 6,000 calls per five minutes,
    and the JSON API has a coarse ceiling against tight loops.
31. **A large auction is created in two transactions.** Sixteen 32-byte labels with a long title need 1331 bytes;
    the options that do not fit into the first transaction are added by a second one (covered by a unit test).

32. **Browser preferences, not account settings.** Rail state, reduced motion, feed layout and wheel sound
    are one validated JSON value in `localStorage` (`vouch.prefs`). A script in the document head mirrors what
    CSS needs onto `<html>` before the first paint, so the prerendered shell stays static (no cookie read on
    the server) and nothing flashes.
33. **The rail is one CSS variable.** `--rail-w` drives the rail's width and the content column's padding;
    both transition their own property, so they move together. Labels are clipped by the narrowing rail
    rather than removed, and icons keep their position (the row padding is sized for that).
34. **Reduced motion has three states.** System (default), on, off. The Tailwind `motion-reduce` /
    `motion-safe` variants are redefined to honour `data-motion`, and components use one hook instead of the
    animation library's, so CSS and JS always agree.
35. **What "Delete my data" deletes.** Profile details and avatar, comments, likes, the follow list, stories
    with media, story views. Kept: post content, proofs and dispute notes (the readable half of on-chain
    hashes that other people's money may depend on), followers (their choice), the faucet's grant log (abuse
    limits). Files are deleted before rows; rows go in one statement. Easy to change: the list is two SQL
    constants in `lib/server/user-data.ts`.
36. **Deletion is confirmed twice.** The person types their @username (or `delete` without one); the
    server repeats the check against the on-chain profile. The export refuses cross-site fetches.
37. **Wheel sound is synthesised** (Web Audio, no assets), on by default, with a mute button next to the
    wheel and a switch in Settings. `lib/client/sound.ts` exposes `tick`, `land`, `win`: the seam for
    recorded or generated audio later.
38. **The feed has two layouts.** The swipe deck stays the default; the grid shows every open post at once.
    The switch is in the feed header and in Settings (same preference).

39. **Languages: English (default) and Russian.** No detection of the browser language: English until the
    person picks Russian in Settings, so the demo looks the same on every machine. Ukrainian is not shipped
    (it was not asked for); it is used as worst-case *content* in the stress fixtures, and the dictionary
    type makes it a one-file addition (`lib/i18n/uk.tsx` + one entry in `PREF_CHOICES.locale`).
40. **Dictionaries are typed objects, not key strings.** `en.tsx` is the source; `typeof en` is the type of
    every translation. Parametrised sentences are functions. Helpers that produce text take the dictionary
    as an argument, which forces their callers to subscribe to language changes.
41. **Dollar amounts keep the `$` in front in Russian** (`$1 250`, `$12,50`, `$1,2 млрд`): that is how they
    are written in the products people know, and it keeps the figures close to the width the layouts were
    drawn for. Grouping and decimals follow the language.
42. **Server errors are translated by their text**, in the dictionary, instead of adding error codes to
    35 call sites. A test scans the server source for `fail(...)` sentences and fails on a missing
    translation. Blinks, preview cards and page titles stay in English.
43. **No flash of the wrong language.** The prerendered shell is English; the start-up script hides the
    page for a visitor who saved another language until the dictionary is active (4 s safety timer). A
    cookie read on the server would have made every page dynamic.
44. **(Replaced by 48.) Cyrillic typeface: Roboto Flex behind Archivo.** Same axes (weight, width), loaded per character
    range and not preloaded. The loader's automatic stand-in for Archivo claims every character and would
    have caught Cyrillic first, so only Archivo's own name goes into the stack and a Latin-only stand-in is
    declared by hand.
45. **Amounts size themselves to their box** (`figureSize`, container units): the fix for long figures
    in any language, used by the funding figure, the story threshold and the balances.

46. **"Dimmed" instead of a light theme.** A light theme would need the gradient, the scrims and every
    contrast pair re-derived; a dimmed one keeps the Solana look (dark stage, one loud gradient) and only
    lifts the surfaces: bg `#15151d`, section `#1a1a24`, elev `#22222e` / `#2b2b39` / `#363647`, greys a
    step lighter. All text pairs stay above 5:1. Hard-coded surface colours (scrims, wheel, hover states)
    were turned into tokens first, so the theme is one block of variable overrides.

47. **The look comes from the site, not from the brand kit.** The first version took the kit literally
    (purple, green, gradient, parallelogram) and put the slant and a fill on every control; nothing stood
    out. For the redesign the computed styles of solana.com were measured (home, `/ecosystem`, and
    `/wallets`, whose directory is the closest thing there to a product screen) and written down in
    `docs/design-system.md` before any code changed. The site has no slanted control at all, its primary
    button is a white pill, and its labels are mono uppercase.
48. **Geist and Geist Mono, for both scripts** (replaces decision 44). The site's typeface is
    commercial; Geist names it among its influences, has the same plain Swiss construction and ships Latin
    and Cyrillic in one family, so the second font and the hand-made Latin stand-in are gone. Headings are
    500 with −0.03em, the second half of a headline may be 300, nothing is bold.
49. **Budgets instead of taste.** One white primary per screen; green means state (selected, live,
    settled), never a button; the gradient has four homes (story ring and lock, the funding bar of the post
    in focus, the wheel with its "Spin" button, the mark); the slant has two (the mark, the cut end of the
    funding bar). Anything else that wants one of them has to take it from that list.
50. **The order of the feed is a native `<select>` under a styled label.** One compact control instead of
    three buttons, with the keyboard, the screen reader and a phone's own picker for free, and no zoom on
    iOS because the real control stays at 16px. A custom menu would look better open and is easy to swap in.
51. **Dimmed re-derived on the new greys** (replaces the values in decision 46): bg `#14141a`, section
    `#191920`, elev `#20202a` / `#292934` / `#343441`, muted `#b6b6c4`, faint `#9c9ca8`, hairlines at 14% and
    26%. Still at least 4.5:1 for text on every surface.
52. **Preview cards follow the app.** The pictures of Blinks and link previews were the only place still
    showing the slanted block, so they were redrawn with the same glow, pill and round avatar. Drawing
    only; the routes and the numbers they read are unchanged.
53. **Grid tiles are size containers.** What a tile shows depends on its own width, not on the screen:
    below 164px the time left gives way and the title keeps two lines; from 208px it gets three. Found by
    the stress pass at 320px, where two tiles share the screen.

54. **The feed is a list of full cards by default** (28 Nov), in the structure of a photo feed: who and
    when, a 4:5 picture, likes / comments / share / Support, the money as the largest type, then the
    words with "more". Swipe and grid stay as the other two views (one setting, `feedView`, replacing
    `feed`; a saved "grid" is carried over, the old implicit "swipe" is not). A post without a picture
    shows its title set large on the glow of its kind instead of an empty frame.
55. **Keyset cursor pagination for the feed.** The server sorts the chain's posts into one total order
    (sort key, then address) and a page starts strictly after the cursor `(key, address)` of the last
    one. Creation time and deadline never change, so "newest" and "ending soon" can never repeat or
    skip a post; the funding ratio does change, so the client also drops repeats by address. Only the
    posts of a page are joined with the database. `limit` is optional, so the profile grid and the
    wallet's backing list still get everything in one answer.
56. **Only the card in focus moves.** One IntersectionObserver per list decides which card shows the
    most of itself; only that card plays its video and wears the gradient on its funding bar (the bar
    cross-fades), so the "one gradient per screen" budget holds while scrolling. Videos get their
    source only within ~1.5 screens; pictures are `loading="lazy"`; cards far off screen use
    `content-visibility: auto`. Reduced motion: videos wait for a tap.
57. **The way back lands on the same card.** The card at the top of the screen and its offset are kept
    in session storage while scrolling; on the back button or a reload (never on a plain link) the feed
    scrolls that card back into place, loading up to six more pages to find it. The flag survives the
    double effects of development builds. The filters moved into the address (`?tab=&kind=&sort=`,
    replaced, not pushed), so the way back also restores them.
58. **Double tap likes, a single tap opens** (280 ms window, the same code for mouse and touch); the
    heart in the action row likes and unlikes, optimistically, with a rollback if the server refuses.

59. **A story editor instead of the story form** (28 Nov). Full-screen 9:16 canvas: a photo or video
    (gallery, or the camera on phones), or words on one of four brand gradients; text typed on the
    canvas (four type styles, nine colours, backing none / translucent / solid, three alignments);
    stickers: Support (one of the creator's open posts), Mention, Link, Supporters only, time, date,
    emoji. Every layer is dragged with one finger and pinched / turned with two; on a computer a corner
    handle and the wheel (Shift turns) do the same, Delete removes, Ctrl+Z undoes. Centre lines pull a
    layer in within 8 px (and a right angle within 4 degrees); a trash appears while dragging.
60. **What is baked and what stays a layer.** A photo or gradient story is drawn into one 1080 x 1920
    JPEG with its text, emoji and clock (canvas); only the stickers that react to a tap stay JSON layers
    with positions as fractions of the frame (`stories.overlay`, `lib/shared/story-overlay.ts`). A video
    keeps every layer as JSON plus its framing (zoom and offset), because a browser cannot draw into a
    video. Text is laid out once with the canvas's own measurements and the page places exactly those
    lines, so a baked picture matches the editor (letter spacing is left at zero for that reason).
61. **Layers are gated like media.** The overlay of a story is returned only to viewers who may open it;
    a locked viewer gets the ~1 KB blurred preview and nothing else (no layer, no alt text, no link).
    The API validates every layer (types, palette, fonts, bounds, at most 24 layers, http(s) links only,
    a Support sticker must point to the creator's own post, a mention must be a held username) and a
    picture may carry stickers only. Stored rows that fail the schema are shown without layers. Tests
    in `lib/server/stories.test.ts` sign in with real keypairs and search the whole answer for the text.
62. **Numbered migrations.** `MIGRATIONS` in `lib/server/schema.ts` run once per database in order and
    are recorded in `schema_migrations`; each is idempotent on its own. The first adds `stories.overlay`.
    `db/schema.sql` lists them after the tables.
63. **Stories made in the editor are shown whole** in the player (9:16, letterboxed on tall phones) so a
    sticker near an edge stays on screen and tappable; older stories keep the full-bleed crop.

64. **Search folds case in the app, not in the database.** Postgres folds case for ILIKE by the
    database's locale, and the embedded database runs in the C locale, where "Собака" and "собака"
    differ. So the app stores a folded copy of what is searched (`post_content.search_text`,
    `profiles.search_text`: NFKC, lower case, ё to е) and folds the query the same way; the query is a
    parameter of a plain LIKE with `%`, `_` and `\` escaped (`lib/shared/search.ts`). Titles live
    on-chain and are matched in memory with the same folding. A migration with a backfill fills the
    copy for rows written before it (migrations may now carry a `backfill`).
65. **Search lives in the feed.** `?q=` in the address (typed text waits 300 ms), at most 64
    characters (the API answers 400 beyond that). While searching, the title tabs become Posts and
    People: posts keep the kind filter, the order and all three views; people are found by @username
    (every claimed name on-chain) and display name, exact and leading matches first. Matches are
    marked in titles, descriptions, usernames and names.
66. **A feed whose first page fails says so** (with a retry) instead of looking finished; found when
    the search ran against a server that had not applied its migration yet.

67. **Streamer mode replaces, it does not blur.** Names and @usernames become "You" or a stand-in that
    stays the same for the same wallet ("Creator #2", "Supporter #5", "Member #3"); avatars a neutral
    disc without the initial; addresses, balances and every dollar or SOL amount `•••`; bios, profile
    links, Explorer links, signatures, the share sheet's links and the profile form are not rendered;
    pictures and videos of posts and stories give way to the generated backdrop or a notice. The real
    value is not in the page at all (no attribute, no tooltip, no aria-label). One primitive
    (`Sensitive`, plus `SafeText` for free text) and the formatting helpers (`handleOf`, `formatUsd`,
    `shortAddress`, ...) carry it, so most screens needed no change of their own.
68. **What stays on screen.** The content of a post (title, description, the funding percentage, the
    countdown, the kind) stays, because it is what is being shown on stream; addresses, @handles and
    amounts inside that text are masked (`maskText`), and the raised and goal amounts are hidden like
    every other amount, because an exact figure can be matched to a transaction. Post supporter
    counts and likes stay (they describe the post, not a person); followers do not.
69. **Pseudonyms for the address bar.** With the mode on, every link to a profile or post (one helper,
    `AppLink`, now behind every link of the app) points to `/s/<token>`: 17 base62 characters (101
    bits, rejection sampling), unrelated to the page, valid at most 24 hours, the same token for the
    same page within a session. The server keeps `token -> page` with the SHA-256 of a random secret
    that lives in an HTTP-only, Secure, SameSite=Lax cookie (`streamer_links`, a numbered migration);
    one request per screen asks for all of its links. A token that does not open (unknown, expired,
    another browser's, no cookie) shows the same "This link has expired" page; checked byte for byte.
    Turning the mode off deletes every token of the browser and puts the real address back; turning it
    on again makes a new secret.
70. **`/s/[token]` is a page, not a proxy rewrite.** The lookup needs the cookie and the database,
    which a server component has as a matter of course (the proxy would need its own database access),
    and the page sets neutral metadata of its own; reload, back and a new tab all work because the
    server renders the target under the pseudonym. On enabling, `history.replaceState` swaps the
    current address at once, and query parameters that could name someone (`q`, `viewer`, `creator`)
    are dropped; the feed's search stays in memory while the mode is on.
71. **Before the first paint.** The preference is mirrored on `<html>` by the start-up script, CSS
    keeps the page hidden until masking is active (`data-streamer-ready`, 4 s safety timer), and a
    mutation observer keeps the tab title and the link-preview tags at "Vouch" also when Next streams
    a page's metadata in later. Shift+S switches it (the physical key, so a Cyrillic layout works); a
    small amber indicator in the top bar opens Settings rather than turning the mode off.
72. **A leak scanner instead of trust.** `__vouchStreamerScan()` (development) walks every text,
    the attributes a person can see or hover, the title and the meta tags, and lists addresses,
    @handles, amounts and profile links (`findLeaks`, unit-tested). Run on the feed, a profile, a post,
    the story tray and player, the wallet panel and Settings: it found a full address in the wallet
    button's label and post titles with amounts in two labels; all fixed, each screen now reports zero.

73. **Settings is a page, not a sheet** (28 Nov). `/settings/<section>`, one address per section,
    prerendered from `SETTINGS_SECTIONS` (`lib/shared/settings.ts`), which lists only sections that
    work. Wide screens: sections on the left, the open one on the right (`/settings` shows Account).
    Phones: `/settings` is the list, each section a page with a way back. A search over the labels
    of every setting leads to `/settings/<section>#<row>` and marks the row. Entry points: the rail,
    the wallet panel, a menu icon at the top right of one's own profile, the streamer indicator.
    The section route is blocking (`instant = false`) so an unknown section is a real 404.
74. **Reputation, two figures.** Reliability = kept / (kept + broken) promises, "New" while none is
    judged; Track record = asks funded + promises kept + auctions held. Both from the `Profile`
    account the program writes; formulas in `lib/shared/reputation.ts` and `docs/architecture.md`.
    Each figure explains itself in a popover (mouse, 768 px and up) or a bottom sheet (touch).

75. **Payments are read back from the chain, not reported by the client.** The history in Your
    activity takes the wallet's latest 50 signatures and decodes the program's own events from each
    transaction's logs (`lib/shared/vouch-events.ts`): the log is walked as a call stack and only
    `Program data:` lines printed while Vouch is the running program count, so another program
    cannot forge one. Failed transactions are dropped; read transactions are cached by signature.
76. **Closing an account** = the off-chain deletion + a row in `closed_accounts`: the profile and
    its posts leave the feed, search and story row, and the wallet cannot write off-chain until it
    reopens. Post pages stay reachable (supporters may need refunds). On-chain records stay and the
    UI says so.
77. **Blocking is off-chain and silent.** Blocks end follows both ways, refuse follows and comments
    from the blocked side, and hide the blocked creator's posts, comments and stories from the
    blocker. Tips and contributions are transactions and cannot be refused; the sheet says so.

78. **Notifications are rows, written where the event is known.** Off-chain events by their
    routes (after the response, `later()`); on-chain ones from a signature the browser reports
    after a confirmed transaction, read back and decoded on the server; a settled wheel on its
    first read. One `dedupe` key per recipient and event makes every path idempotent. The bell
    polls the unread count every 30 s (Realtime may replace the poll).
79. **Display currency and app lock were not built.** Both were the last items of the settings list
    and were cut for the next priorities; nothing of them is in the app.

80. **No swipe deck.** Swiping money left and right read badly for people asking for help (the
    user's call). Views: Cards (default; one card fits the window: the picture is at most
    `min(55dvh, 640px)` high, fitted whole on a blurred copy of itself, with an explicit width so
    the browser does not narrow the frame to keep the ratio), Compact and Grid. A saved "swipe"
    reads as Cards.
81. **The ⋯ menu is per wallet and off-chain:** saved posts (a Saved tab on one's own profile),
    hidden posts and muted creators (left out of the feed by the server, and at once on screen with
    Undo), reports (one per reporter and post) that only the config's admin or arbiter wallet can
    list at `/moderation`.
82. **The network is named in three places only** (wallet panel, faucet, the "Test USDC" label),
    from `CLUSTER` / `IS_TEST_NETWORK` / `NETWORK_LABEL` in `lib/solana/deployment.ts`. A mainnet
    build shows no devnet marks, no faucet answers in the FAQ and no tour card.
83. **The tour checks itself against the chain.** `/api/onboarding?wallet=` reads the wallet's
    confirmed transactions (contributions split by post kind, tips) and its `SupporterStats`
    accounts against live supporter-only stories; every done step links its transaction. The
    first visit connects the demo wallet once (a flag in the browser, so a disconnect is final).
84. **Seed pictures are generated** (`scripts/posters.ts`: posters and avatars in the app's
    palette). No third-party image is used. Existing posts keep their text-only content because
    their content hash is on-chain; five new posts carry pictures.
85. **JSON parameters are cast `$n::text::jsonb`.** The Postgres driver serialises a `jsonb`-typed
    parameter itself, so a pre-encoded JSON string became a JSON string value in production (empty
    profile links, failing `jsonb_array_elements_text` filters). A migration unwraps old rows. Row
    level security is only enabled where it is off, which stopped cold starts from deadlocking.

86. **Solana Pay reuses the Blink endpoints.** A transaction request (`solana:<https link>`) is GET
    label/icon + POST `{account}` -> `{transaction, message}`, which is what the Action routes already
    answer; the QR only percent-encodes the link with `amount` (and `option`). One code path builds
    the transaction for the app, Blinks and phones.
87. **Realtime is Broadcast with hints only.** The server posts to `/realtime/v1/api/broadcast` with
    the service key (`vouch:post:*`, `vouch:feed`, `vouch:wallet:*`); browsers listen with the
    anonymous key and refetch. `postgres_changes` is not used, so no table is published, and a hint
    carries no data. The feed refetches at most every 4 s. Without public Supabase keys the client
    does not connect (local development keeps polling).
88. **Two database connections per serverless instance**, idle ones closed after 5 s: the pooler
    counts clients across all instances (200 on the free plan).

89. **One floating layer for the post menu.** The dropdown is portalled to `body` and positioned
    from its button's rectangle (fixed coordinates, recomputed on scroll and resize) instead of
    sitting inside the card: a card's `overflow: hidden` cannot cut it, and the same code places it
    in Cards, Compact and Grid. No positioning library: a menu of six items needs two flips and a
    clamp.

## Plan

| Phase | Scope | State |
|---|---|---|
| 0 | Toolchain, decisions, scaffold | done (26 Nov) |
| 1 | Program: config, faucet, profiles, asks, promises (bond, proof, votes, disputes), auctions (3 modes, VRF), tips, supporter stats; LiteSVM tests; devnet deploy; generated TS client | done (26 Nov), 60 tests |
| 2 | Web core: wallet, sign-in, feed with swipes, create post, contribute, refund, claim, faucet page, profile, follow, tip | done, verified in the browser |
| 3 | Auction UI: options, live totals, wheel (elimination, single spin, top wins), fairness verification | done, all three modes verified on devnet |
| 4 | Stories with supporter gating, full promise flow UI, Blinks (Solana Actions) | done; Blinks verified by simulation, not yet through a Blink client |
| 5 | Seed data, README, architecture doc, demo script, CI, security and UI stress passes | done locally |
| 5 | Supabase + Vercel deployment, tests on real wallets and phones, demo video, submission | waiting for accounts (see below) |
| 5 | Visual redesign after solana.com | done, merged into `main` (28 Nov) |

Cut so far: packaging for the dApp Store (TWA). Everything else in the original scope is in.

## Manual actions

Things that cannot be scripted (accounts, logins, approvals), in the order they unblock work:

- [x] **First push**: done 26 Nov, https://github.com/bobxx22/vouch. The local-tooling names stay in `.gitignore` as asked.
- [x] **Push** of the review fixes of 26 Nov (evening) and the hackathon work of 27 Nov: done 27 Nov
      (29 commits), CI green.
- [x] **Top up devnet SOL**: done by the user on 26 Nov, deployer now holds 12.18 SOL (a program upgrade is possible again).
- [x] **Decide on the redesign:** kept (28 Nov). Merged into `main`, the branch deleted. Record the demo
      video on the new look.
- [x] **Push** of the redesign: done 28 Nov (`0000c03..23b8055`), CI green (run 46116787768).
- [x] **Push** the work of 28 Nov: allowed after each finished task (28 Nov, 11:45 UTC); pushed.
- [ ] After the push, on the deployed app: open a story editor on a real phone (camera input, pinch,
      keyboard over the canvas), and run streamer mode once over https (the cookie is Secure).
- [x] **Supabase + Vercel**: done by the user on 28 Nov (production URL above).
- [ ] ~~**Supabase project** (free tier).~~ Put `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and the pooled
      connection string `DATABASE_URL` (Connect → Transaction pooler) into `.env.local` to test the cloud drivers
      locally first, then into Vercel. The app creates its tables and buckets itself.
- [ ] **Vercel project**: import the repository, Root Directory `app`, env variables from the README table
      (`NEXT_PUBLIC_APP_URL`, `SESSION_SECRET`, `HELIUS_API_KEY`, `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`,
      `SUPABASE_SERVICE_ROLE_KEY`, `FAUCET_SECRET_KEY`). Then `SEED_APP_URL=https://<app> pnpm script seed`.
- [ ] **Dedicated faucet keypair** for the cloud: `solana-keygen new -o faucet.json`, send it 5 devnet SOL
      (every new wallet costs it about 0.023 SOL), paste the file's contents as `FAUCET_SECRET_KEY`. Do not use
      the deployer key there. On the judging day raise `FAUCET_DAILY_SOL` if the default of 3 is not enough.
- [ ] **Scan a Solana Pay QR with a phone** (could not be done here): on https://vouch-psi-six.vercel.app
      open a profile (e.g. `/u/nova`) and press **Pay with phone** (or an open post's **Pay with phone**
      in its action row), pick $1. On an Android phone with Phantom (Settings -> Developer settings ->
      Testnet mode -> Solana devnet) or Solflare (network: devnet), fund the wallet with devnet SOL and
      test USDC first (open the site in the wallet's browser -> Faucet -> Claim with my wallet), then use
      the wallet's QR scanner on the code. Expected: the wallet shows "Tip" with the Vouch icon, then a
      transaction "$1 tip to @nova"; after approving, `/u/nova` shows the new support and the payment
      appears in **Live on-chain** on the feed. The same endpoint already passed a simulated run.
- [ ] **Test with real wallets** on the deployed URL: Phantom or Solflare on devnet (desktop), and a wallet through
      Mobile Wallet Adapter on Android / Seeker. Open a Blink through the Share sheet → "Preview the Blink".
- [ ] **Confirm the exact submission deadline hour (UTC)** from the hackathon dashboard.
- [ ] **Record the demo video** (< 3 min, script in `docs/demo-script.md`), add screenshots, fill in the submission
      form, then replace the two "_added at submission_" cells and the "during the hackathon" list in the README.
- [ ] Check whether partner tracks (Supabase, Solana Mobile, …) were announced and opt in.

## Android app (branch `mobile`, folder `mobile/`)

Native Android client for the Solana Mobile track ("Best Seeker Mobile App"). Built on 28–29 Nov on its
own branch and worktree (`../vouch-mobile`); the web app (`app/`) and the program are untouched. Nothing is
pushed.

**State (29 Nov, 00:05 UTC):** the app is written and builds into a release-signed APK on this machine
(`mobile/dist/vouch.apk`, arm64-v8a, armeabi-v7a and x86_64, 55.4 MB; SHA-256
`97df628bd0a04707f1561a5a0e8f974361799ba32e1d039abbcb9d4ccca3db65`, also in `mobile/dist/vouch.apk.sha256`).
Typecheck, lint and formatting are clean and 105 tests pass.

**What is verified, and what is not.**

- Verified here: every screen renders and behaves in tests that run React Native's real JavaScript in
  Node (feed, post with the whole payment, profile and tip, wallet, people, home tabs, the wheel); the
  wallet provider; sign / send / confirm against a fake cluster; the transactions the phone builds (a
  contribution to an open ask, promise and auction, and a tip) pass `simulateTransaction` against the
  deployed program on devnet; address derivation equals Solana Kit's; the wheel replay reaches the stored
  result for three wheels settled on devnet by the live VRF oracle; the APK is signed with the release
  certificate and its bundle is Hermes bytecode with the expected program, mint and API addresses.
- Looked at with my own eyes, in a browser: the same React Native code runs through Expo Web, so every
  screen was opened at phone size against the deployed API with a stand-in wallet (feed, a post, the
  payment from the amount to "Confirmed", an auction's options, the wheel replay of a wheel settled on
  devnet, a profile, people, the wallet). That pass found one real bug and a few layout details, all
  fixed (see M17). It shows layout and behaviour, not Android's own rendering or fonts.
- **Not verified on a phone yet; runs on the MuMu emulator (M18).** Earlier note: No Android device was attached, and
  the emulator cannot start on this machine: there is no hypervisor driver (installing one needs
  administrator rights) and software emulation crashes or hangs (emulator 37.3.10, Android 15 image).
  So the native side is untested: start-up, fonts and icons, layout on a real screen, and the Mobile
  Wallet Adapter hand-off to Phantom / Solflare. This is the first thing to do with a phone.

What is in it:

- Scaffold: `npx solana-mobile@latest create mobile -t gh:solana-mobile/templates/mobile/expo-kit-minimal`
  (Expo SDK 58, React Native 0.88, Solana Kit 8.6, Seeker Connect 0.2 over Mobile Wallet Adapter).
- Screens: Feed (kind filters, pull to refresh, endless scroll), Post (media, terms, raised figure,
  supporters, auction options, Support, the wheel replay), Profile by `@username` (reputation figures,
  posts, the viewer's on-chain support total, Tip), People (search by username or name), Wallet (connect /
  disconnect, SOL and test USDC, faucet, Explorer).
- Payments: `supporter_contribute` and `supporter_tip_creator` built on the phone with the generated
  client (a copy of `app/src/generated/vouch`), simulated, signed by the wallet app, confirmed by polling.

Decisions (mobile):

- **M1. Template `expo-kit-minimal`**, not the web3.js or Uniwind ones: Solana Kit is what the web app and
  the generated client already use, and plain `StyleSheet` keeps the native build small and predictable.
- **M2. Seeker Connect for the wallet.** It is what the official template ships: the Seeker's certified
  wallet when there is one, any Mobile Wallet Adapter wallet (Phantom, Solflare, Backpack) otherwise.
- **M3. Sign in the wallet, broadcast from the app.** `signTransactions` when the wallet offers it, then
  our own send / re-send / poll loop (the same as `app/src/lib/solana/send.ts`); `signAndSendTransactions`
  as the fallback. A wallet left on mainnet therefore cannot send the payment to the wrong cluster.
  Because no wallet could be tried here, the Wallet tab also has a switch ("Who sends a signed
  transaction": Vouch / The wallet) that forces the fallback without a rebuild.
- **M4. Simulate before opening the wallet**, so the program's refusals and an empty wallet are sentences in
  the sheet. The generated client drops its messages in production bundles, so the ones a supporter can
  meet are spelled out in `mobile/solana/errors.ts`.
- **M5. RPC through the web app's proxy** (`/api/rpc`, keyed, no key in the APK) with the public devnet
  endpoint as fallback. Data through the web app's JSON API; no backend of its own.
- **M6. Core `Animated` and `PanResponder` for motion and the sheet**, and the app's own number pad for
  amounts: no system keyboard over a bottom sheet, nothing that depends on a brand-new gesture API that
  could not be tried on a device here.
- **M7. Own tab bar on one screen** instead of a tabs navigator: three panes kept mounted, so the feed is
  where it was left; pushed screens (post, profile) are the native stack with the system back gesture.
  The open tab lives in a small store, so the payment sheet's "Get test USDC" can open the wallet.
- **M8. Local Gradle build, not EAS** (nobody was signed in to Expo). JDK 17 as a zip in `~/.jdks/temurin-17`
  (the system JDK 25 and `JAVA_HOME` are untouched), Android SDK in `%LOCALAPPDATA%\Android\Sdk`.
- **M9. Windows path limit.** The NDK build failed in `ninja` 1.10 (bundled with the SDK's CMake 3.22.1) on
  object directories past 248 characters. A `subst` drive did not help (Expo and the React Native plugin
  resolve it back to the real path). Fix: long paths were already enabled in Windows, so the newer
  `ninja.exe` (1.12.1, from the SDK's CMake 3.31.6 package) replaces the old one in
  `Sdk\cmake\3.22.1\bin` (the old one is kept as `ninja-1.10.2.exe.bak`).
- **M10. Release signing by a config plugin** (`mobile/plugins/with-release-signing.js`): the keystore is
  `~/.config/vouch/vouch-release.keystore` with its passwords in `~/.config/vouch/keystore.properties`
  (a copy of the keystore is in `mobile/`, ignored by git). Certificate SHA-256
  `57:6D:21:F6:B4:7C:BF:AD:3B:2B:56:70:87:26:27:82:C2:3E:E8:B5:BD:47:6D:06:81:21:AB:00:D3:63:74:FC`.
- **M11. R8 minification is off** for the APK (`npm run apk -- --minify` turns it on): the unminified
  build is larger but cannot lose a class that a native module looks up by name, which could not be
  checked on a device here.
- **M12. arm64-v8a and armeabi-v7a** in `dist/vouch.apk`: every current phone and the Seeker are 64-bit
  ARM, and some budget phones still run a 32-bit Android, on which a 64-bit-only APK does not install.
  `--archs=arm64-v8a` makes the smaller 64-bit build, `--archs=arm64-v8a,x86_64` adds emulators.
- **M13. The payment sheet is drawn inside the screen, not in a system modal.** Seeker Connect shows its
  own cards in the activity's window; a modal would cover them. The back button closes the sheet first.
- **M14. Addresses are derived with the app's own SHA-256** (`@noble/hashes`) and every account is named
  explicitly in the synchronous builders. Solana Kit's helper hashes through WebCrypto, which on a phone
  is a native module that could not be exercised here; a payment must not depend on it. Tests hold the
  derivation to Kit's for random seeds, to the generated client and to the associated token account.
- **M15. Tests on real React Native instead of a device.** With no phone and no emulator, the screens are
  rendered and driven in Node by `vitest-native` (React Native's own JavaScript, native modules stubbed in
  `mobile/test/setup.tsx`). It cannot see layout or native code, but it does catch a screen that throws.
- **M16. The wheel on the phone is a replay only.** `mobile/solana/wheel.ts` is the web app's port of
  `programs/vouch/src/wheel.rs` with the same Rust vectors; the page of a settled wheel auction spins
  through the rounds and says "Verified on this phone" when its result equals the stored one. Spinning a
  wheel (the creator's `creator_spin_wheel`) stays on the web.

- **M17. A browser as a stand-in for a phone.** Expo Web renders the app's own components, so with a
  temporary stand-in for the wallet module and a read-only proxy to the API the whole app could be walked
  through at 375 x 812. Found there: a wallet that connected in the middle of a payment reset the payment
  sheet while the payment went on behind it (the post was cached under a key that included the viewer, so
  connecting blanked the screen and remounted the sheet). The post now loads under its own key; a test
  reproduces the case. Also from that pass: a scrim under the floating buttons, larger wheel numbers,
  "People" lists the creators who have something open. The stand-in files are not in the repository.

- **M18. First run on an emulator (MuMu Player, Android 12, 29 Nov 00:15 UTC): it closed at start-up**
  with `SoLoaderDSONotFoundError: libreactnative.so`. MuMu is x86_64 and ran our ARM-only APK through
  its ARM translator; native libraries were stored uncompressed inside the APK and loaded from there, and
  React Native looked for them in `lib/x86_64`, which did not exist. Fix: the APK now carries x86_64 as
  well, and libraries are extracted at install time (`expo.useLegacyPackaging=true`, which also
  compresses them: 55 MB for three ABIs instead of 80 MB for two). After the fix, on MuMu: the feed, a
  post, the payment sheet, "no wallet installed" handled with the Seeker Connect card and our sentence,
  a deep link, the wheel replay with "Verified on this phone". A payment needs a wallet app in the
  emulator (Phantom or Solflare from Play Store), which is not installed there yet.

Build: `cd mobile && npm install && npm run apk` with `JAVA_HOME=C:\Users\bobx\.jdks\temurin-17` and
`ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk` → `mobile/dist/vouch.apk` and its `.sha256` (about four minutes;
`npm run apk -- --no-prebuild` after a change in JavaScript only, about two). For an emulator add x86_64:
`npm run apk -- --archs=arm64-v8a,x86_64`.

If something is wrong on the phone: `adb logcat -s ReactNativeJS:V AndroidRuntime:E` while reproducing it
shows a JavaScript error or a native crash with its reason.

Left on the machine by this work, safe to remove: the emulator, the Android 15 system image and the
virtual device `vouch` (`%LOCALAPPDATA%\Android\Sdk\emulator`, `...\system-images`, `~/.android/avd/vouch.avd`,
about 4 GB), and `%TEMP%\vouch-dl` (downloads and build logs).

Not built (listed in `docs/mobile-app.md`): creating posts, claims and refunds, the promise review,
stories, sign-in for likes and comments.

Needs user (mobile):

- [ ] **Install `mobile/dist/vouch.apk` on an Android phone and run the flow** (connect → faucet → support
      → Explorer → tip → the wheel replay on `@nova`'s finished auction). Until that is done the app
      counts as untested on a device.
- [ ] Say "yes" to: pushing the branch `mobile`, a GitHub Release with the APK, merging into `main`.
      The code link in the track entry (`docs/mobile-app.md`) points at `main`, so it works after the merge.
- [ ] Add the Solana Mobile track to the submission (text in `docs/mobile-app.md`) and record the phone
      video (script in the same file).
- [ ] Screenshots of the app for the README, taken on the phone.
- [ ] Optional, for cloud builds later: `npx eas-cli login` (not needed for the local build).

## Hackathon rules checked (hack.dev3pack.xyz/faq, 26 Nov)

- Building before kickoff is allowed for Solana projects; the README must be transparent about before vs. during.
- Open source is mandatory. Devnet program addresses are accepted.
- Demo video strictly under 3 minutes, real product. Submission: name, one-liner, description, program address, images, video, repo, live link, team.
- Judging: Product + Technical rubrics; top 100 get code inspection, founder-market fit and live demo verification.

## Log

- **26 Nov, 06:00** — Toolchain verified (anchor 1.2.2, solana 4.3.2, rustc 1.100 host / 1.89 workspace, node 26, pnpm 12).
  Devnet balance 5 SOL. VRF provider and data storage chosen. Anchor workspace scaffolded, program keypair backed up.
- **26 Nov, 06:25** — Program written and tested: 21 instructions, explicit status machine, wheel math as a pure module with
  unit tests, LiteSVM suite running the real SPL Token and VRF programs (the randomness request is a real CPI; the callback is
  delivered by impersonating the VRF identity PDA). Deployed to devnet. Deployer balance after deploy: 2.65 SOL.
- **26 Nov, 06:30** — Next.js 16.4 app scaffolded in `app/` (React 19.3, Tailwind 4, Kit 8.6). Program client generated with
  Codama into `app/src/generated/vouch` (IDL committed in `idl/`). `pnpm script devnet-setup` created the test mint and the
  config. Wheel math ported to TypeScript and checked against 24 vectors printed by the Rust implementation.
  `pnpm script devnet-smoke` runs the whole auction flow on devnet against the live oracle. Deployer balance: 2.53 SOL.
- **26 Nov, 08:00** — Web app verified in the browser on devnet with the demo wallet: faucet, username claim (`@maya`),
  ask + contribution, wheel auction `3CZandZ82ddtEWjm9EGyBkMWdbDJFwJ6BdEjSZodrFHm` (4 options, live VRF, replay with
  round-by-round reveal, "verified in your browser").
- **26 Nov, 09:30** — Profile page, tips, follow, profile editing, share sheet. Stories: composer (photo / video / text,
  four access levels), player (tap, hold, pull down, keyboard), unlock flow: locked story → sign in → "Tip $25 to
  unlock" → on-chain tip → the same story opens within seconds. Blinks and preview cards. Icons generated by
  `pnpm script make-icons`. Lint (`eslint .`) and `pnpm typecheck` are clean.
- Test data on devnet: ask `CPaG3Ltppz5p8JcobUihXd9ud1fj7m6rqC49qW5Udfdn`, promise `B7JnUxb7GVS7sMiquKEyg1RYXrDpU18yPUZSwjCSkZYL`,
  demo accounts `Ch5L…h1MT` (@maya), `FjqL…PRZ1`, `9rRQ…ZvB9`.
- Decision: transactions are built as v0 for now (every wallet signs them and all of ours fit in 1232 bytes); the client
  version is a single config value. Useful commands: `anchor build`, `cargo test -p vouch`, `cd app && pnpm generate`,
  `pnpm script devnet-setup`, `pnpm script devnet-smoke`, `pnpm test`.
- **26 Nov, 10:40** — Second session. The preview browser came back with empty storage, so the first demo accounts
  were gone: added the development seed for the demo wallet and re-ran every flow with fresh accounts. Found and fixed
  along the way: "not enough USDC" shown when SOL for rent was missing; the faucet refusing SOL during the USDC cooldown;
  the phone feed needing a scroll to reach the money and the buttons.
- **26 Nov, 11:00** — `pnpm script seed` (4 creators, 12 posts, 20 contributions, 2 tips, follows, comments, 8 stories),
  CI workflow, README, `docs/architecture.md`, `docs/demo-script.md`. Deployer balance after seeding: 2.18 SOL.
- **26 Nov, 11:30** — Security review and fixes (decision 23), stress fixtures and layout fixes (decision 24), link
  previews (decision 25). `pnpm typecheck`, `pnpm lint`, `pnpm test` (27), `pnpm build` and `cargo test -p vouch` (58)
  all pass. CI has not run yet (nothing is pushed).
- **26 Nov, 21:30** — Review pass before kickoff: read the program instruction by instruction, re-ran every
  flow in the browser on devnet, probed the web app with a script (74 checks: forged sessions, cross-site
  requests, direct access to private media, uploads, the RPC proxy), built from a clean clone.
  The deployed program matched the repository byte for byte. Found and fixed:
  - program: a creator could postpone refunds of an unanswered spin forever by asking again; a late oracle
    answer could settle an auction whose grace period was over (two failing tests first, then the fix,
    decision 27). Upgraded on devnet in place; the smoke test against the live oracle passes on the new build.
  - web: transactions from scripts and the server faucet could hang on a throttled WebSocket (decision 26);
    arrow keys in the story player also drove the feed underneath; posts that no longer accept money sat in
    the swipe feed (decision 28); the review window was invisible before funding (decision 29); a used sign-in
    nonce could be replayed with its signature; `Origin: null` produced a 500 instead of a 403; an auction with
    sixteen long options did not fit into one transaction (decision 31); the faucet locked a shared network
    after a dozen grants (decision 30); the winner's name broke mid-word inside the wheel hub; wheel chances
    were truncated instead of rounded; inherited object keys passed the upload type check.
  - `cargo test -p vouch` (60), `pnpm typecheck`, `pnpm lint`, `pnpm test` (30) and `pnpm build` pass.
  - Left on devnet by an interrupted smoke test: the auction `Ebd3Nk3chtppXBB91iLbhjaKEAuc7yp74LjTiftihX8N`
    ("Smoke test: what should I play next?"). Its wallets are gone; it leaves the feed at its deadline.
  Deployer balance: 11.92 SOL (0.15 SOL went to the throw-away wallets of two interrupted smoke tests).
- **27 Nov, 08:00** — Kickoff day. New during the hackathon: the collapsible rail (button, `[`, tooltips,
  state restored before the first paint), the settings sheet, download / delete my data with tests that sign
  in with real keypairs (16 cases: forged and expired sessions, cross-site requests, missing confirmation,
  another wallet's data untouched), the feed grid and the wheel sound. Checked in the browser at 1280 px and
  375 px with the demo wallet: every switch, the download (file content inspected), and a deletion on demo
  account 3 (a like, a comment and a follow created for the test, then removed through the sheet).
  `pnpm typecheck`, `lint`, `test` (59) and `build` pass.
  - Found on the way: a stylesheet edit made while `next dev` was still starting was not picked up until the
    file changed again; and `describeError` showed the transaction message for failures of the app's own API
    (now the server's sentence is shown).
- **27 Nov, 08:25** — English + Russian. About 600 entries moved out of 30 components and helpers into
  `lib/i18n`; language switch in Settings; locale-aware numbers, dates, durations and plurals; server
  sentences translated on the client; Cyrillic through a second variable font. 16 new tests (75 in total).
  Stress pass in Russian with Ukrainian worst-case content at 375 px and 320 px, checked with a scanner
  script in the browser (content off-screen, labels wider than their control, clipped or overflowing text)
  and by eye. Found and fixed:
  - an auction option row squeezed the option's name to 15 px next to the longer "Поддержать" button:
    the amount and the button now wrap together under the name;
  - "Колесо остановилось" was wider than a grid tile: tags can no longer outgrow their container, and
    the Russian statuses were shortened;
  - `$1,2 млрд из $10 млрд` pushed the percentage out of the card, the `$1 000 000` threshold of a
    locked story was cut off, the SOL balance overflowed its cell at 320 px (in English too): headline
    figures now size themselves to their box;
  - the story's access tag crowded the author's name out of the header: the tag is the part that shrinks;
  - the new layout switch did not fit next to the English tabs at 320 px: tighter below 360 px;
  - a post whose picture fails to load showed a broken-image icon: falls back to the generated backdrop;
  - Cyrillic was drawn in Arial at first, because the font loader's stand-in claimed it (decision 44).
- **27 Nov, 08:30** — "Dimmed" theme (decision 46): a `theme` preference mirrored on `<html>` before the
  first paint, a switch in Settings, and the browser's theme colour following it. Checked on the feed, a
  settled wheel auction and the settings sheet at 1280 px and 375 px, in both languages. 76 tests pass.
- **27 Nov, 08:40** — Closing checks for the day. The production build (`next start`, its own data folder)
  opened with saved preferences `ru` + `dimmed` + collapsed rail: the right language, theme and rail from
  the first frame, Cyrillic from the second font, no console errors, no development switch. On the dev
  server, a tip typed as `1,5` in the Russian interface went through on devnet from demo account 3 to
  `@nova` ($1.50; the profile then showed the on-chain support total). Still to do by hand: push, deploy,
  real wallets and phones (see "Manual actions"); on a phone, check the Russian keypad's comma in an
  amount field and the wheel sound after a tap.
  Deployer balance: 11.90 SOL (one sponsored faucet top-up of 0.02 SOL at 06:56, before today's work; the
  work itself spent nothing from it).
- **27 Nov, 08:55** — Pushed the 29 local commits (`8b29685..2ee8eaf`): the review fixes of 26 Nov (evening)
  and today's work. Checked before the push: no key, `.env` file or local note is tracked, and nothing in the
  diff looks like a secret. CI on the pushed head is green (run 45954985719): 60 program tests, 76 app tests,
  the committed IDL matches the build.
- **27 Nov, 23:15** — Visual redesign on the branch `redesign-solana` (`main` untouched, nothing
  pushed; `git log main..redesign-solana` lists the steps). Before any code: solana.com measured at 1280 px and 375 px (home,
  `/ecosystem`, `/wallets`) and written up in `docs/design-system.md`; two directions weighed, the
  monochrome one taken (the other kept a gradient primary and glass cards, closer to the old loudness).
  Order of work: tokens and type → shared components → shell → feed and cards → post page, promise
  timeline, wheel → stories → profile → create → faucet → settings and wallet → preview cards. After
  each step `pnpm typecheck`, `lint`, `test` (76) and `build`, then the browser at 1280 px and 375 px,
  Dark and Dimmed, English and Russian.
  - What changed for the eye: every parallelogram control is gone (pills for actions, small radii for
    data, round avatars); one white primary per screen instead of several green ones; the feed's seven
    filter buttons are underlined tabs, one sort menu and an icon pair; "Add story" is a dashed ring in
    the story row; the devnet badge is a mono label with a dot and the wallet button an outline; labels
    are mono uppercase; headings are Geist 500 with a light second half where there is one.
  - Found on the way: writing `-webkit-backdrop-filter` next to `backdrop-filter` made the build keep
    the prefixed one alone, so the sticky bar had no blur in Chromium (the old stylesheet had the same
    pair in an unused utility); a stylesheet edit was again not picked up by the dev server until the
    file was touched from the shell; mono uppercase tags are wide enough to push a long title out of a
    140px tile (decision 53); a light word is narrower than a medium one, so title tabs shifted their
    neighbours until each reserved the width of its heavier state.
  - Final passes: worst-case data on every screen at 375 and 320 px in Russian (one break, fixed; one
    limit kept: a feed tile with a wrapped status tag can still clip its last line below 360 px, which
    only fixtures can produce because the live feed lists open posts only); an interface-guidelines pass
    (skip link, colours for the native menu, a hover state in the tab bar); a motion pass (nothing new
    moves except colour on hover; the funding bar is two transforms; press feedback and reduced motion
    as before). Not changed, noted: the rail still animates when toggled with `[`, and the feed's
    filters are not in the URL.
  - Screenshots of every screen before and after are in `shots.local/` (not in git).
  Deployer balance unchanged: 11.90 SOL (the redesign sent no transaction).
- **28 Nov** — The redesign is kept: merged into `main` (`--no-ff`, so the steps stay readable in the
  history) and the branch deleted. Pushed (`0000c03..23b8055`); CI on the pushed head is green
  (run 46116787768): program build, tests and IDL check, app typecheck, lint, tests and build.
- **28 Nov, 09:00** — Feed as a list of full cards, the new default (decisions 54–58): cursor pagination
  in `/api/feed` (`limit`, `cursor`, `nextCursor`, `liked` per post for the signed-in wallet), infinite
  scroll in all three views, skeleton cards, filters in the address, the position restored on the way
  back and after a reload, likes from the card. Checked in the browser at 1280 / 375 / 320 px, Dark and
  Dimmed, English and Russian, live data and worst-case fixtures (one fix: the action row overflowed
  at 320 px with five-digit counts; the Support label now gives way below 380 px). `pnpm typecheck`,
  `lint`, `test` (89) and `build` pass. Next: the story editor, search, streamer mode.
- **28 Nov, 09:25** — Story editor (decisions 59–63): canvas, gestures, text, stickers, audience,
  preview, baking, overlay column with a migration, gated layers in the API, the player showing layers
  and live stickers. Checked in the browser at 375 px and 1280 px: a gradient story with text, emoji and
  the supporters badge; a photo (generated in the page) zoomed and panned, with heavy purple text, a
  mention and a link sticker; a WebM video (recorded in the page) with a mono caption. The player
  showed each exactly as the editor did, the stickers as links, and a visitor without a session got
  only the blurred preview. Found on the way: the link field (`type="url"`) let the browser's own
  validation block "example.com" before the editor could add the https:// (fixed with `noValidate`).
  The test stories were deleted afterwards. `pnpm typecheck`, `lint`, `test` (108) and `build` pass.
  - Hidden-pane testing note: React 19 reveals streamed Suspense boundaries with requestAnimationFrame,
    which a hidden browser pane never runs; the server output was correct (checked with curl).
- **28 Nov, 09:35** — Search (decisions 64–66): posts by title and description through `q` on
  `/api/feed`, people through `/api/search/people`, folded copies with a backfilling migration, the
  field in the feed (a button on phones, a field next to the order on wide screens), Posts / People
  tabs, highlighting, empty states. 21 new tests (escaping, Cyrillic, ё, an injection attempt, the
  length limit, filters, the backfill). Checked in the browser at 375 px and 1280 px. Also: the Support
  label in the feed card stays on 375 px phones now (the row is a size container; the label gives
  way below 21rem and shortens instead of overflowing). `pnpm typecheck`, `lint`, `test` (129) and
  `build` pass.
- **28 Nov, 09:50** — Streamer mode (decisions 67–72): masking across every screen, pseudonyms with
  their table, routes and page, the switch (Settings, Shift+S, indicator), the boot-time guard, the
  leak scanner. 15 new tests (tokens: format, uniqueness, even distribution, unrelated to the page,
  reuse, expiry, deletion, other browser, no cookie, refused targets, no secret in the database;
  masking and leak patterns). Checked in the browser: Shift+S on a profile swapped the address to
  `/s/...` and the title to "Vouch"; a post opened through its pseudonym and survived a reload; Off
  put `/p/...` back and the old pseudonym then showed "This link has expired"; 375 px in Russian and
  Dimmed after a reload with the mode saved. One Next.js error fixed on the way (the pseudonym page
  needed `connection()` before anything time-dependent). `pnpm typecheck`, `lint`, `test` (144) and
  `build` pass.
