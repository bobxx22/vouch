# Progress journal

Working log for the Dev3pack Global Hackathon build (27–29 Nov 2026). Updated after every finished step so work
can resume after an interruption: read this file first, then `git status` and `git log -5`.

## Status

- **Current phase:** 4 — promise flow check in the browser, then phase 5 (docs, CI, seed, deploy)
- **Last finished step:** profiles (follow, tip, edit, share), supporter-gated stories (composer, full-screen player,
  unlock by tipping, verified on devnet), Blinks (Solana Actions for posts and tips + preview cards, transactions
  simulate fine on devnet), PWA manifest + icons, `.env.example`, `db/schema.sql`, clean lint and typecheck
- **In flight:** promise `B7JnUxb7GVS7sMiquKEyg1RYXrDpU18yPUZSwjCSkZYL` (creator Demo 1 `@maya`, funded $20 by Demo 2,
  delivery window 10 min from 26 Nov ~06:05 UTC) is waiting for "Submit proof" → approve → claim in the browser.
  If the window has passed it shows as broken: then test the refund + bond share path with it and create a new one.
- **Next steps, in order:** finish the promise flow test (proof, approve, dispute + `pnpm script resolve-dispute`),
  test claim / refund / cancel and the feed story tray, phone-width pass, seed script, GitHub Actions CI,
  README, `docs/architecture.md`, `docs/demo-script.md`, `pnpm build`, security pass, Vercel + Supabase instructions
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
| Program ID | `BtDABTrFMY6h2XjnbdcLVLfmTBM9CrCs8Hw6T6L4iCtk` (deployed 26 Nov, slot 526387199, 460,960 bytes, upgradeable) |
| Deployer / admin | `6v8Wy9TEhfZXzdXVspXYs7bh42N7B7z9jALkz83yxKoC` |
| Test USDC mint | `75UvCoSERRgfJknKe7rMgw4DgsS5fba6dVMh1aEPj3Wc` (6 decimals, mint authority = config PDA, Metaplex metadata) |
| Config PDA | `82vJofMgsiForcmGvXyAw7KMK1t22AXNBVH4aAx3VGp1` (admin = arbiter = deployer; faucet 1,000 USDC / 10 min) |
| Live URL | — |
| Repository | — (local only until the first push is approved) |

Program keypair backup: `~/.config/solana/vouch-program-keypair.json` (never committed).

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

## Plan

| Phase | Scope | Estimate | State |
|---|---|---|---|
| 0 | Toolchain, decisions, scaffold | 1 h | done (26 Nov) |
| 1 | Program: config, faucet, profiles, asks, promises (bond, proof, votes, disputes), auctions (3 modes, VRF), tips, supporter stats; LiteSVM tests; devnet deploy; generated TS client | 6–8 h | done (26 Nov) |
| 2 | Web core: wallet, sign-in, feed with swipes, create post, contribute, refund, claim, faucet page, profile, follow, tip | 8–10 h | done; claim / refund / cancel still to be clicked through in the browser |
| 3 | Auction UI: options, live totals, wheel (elimination → instant → top wins), fairness verification | 4–5 h | elimination wheel verified on devnet with replay; instant and top-wins built, not yet clicked through |
| 4 | Stories with supporter gating, full promise flow UI, Blinks (Solana Actions) | 6–7 h | stories and Blinks done; promise flow built, browser test in flight |
| 5 | Supabase + Vercel, seed data, README, architecture doc, demo script, security + UI stress passes | 6 h | started: icons, manifest, `.env.example`, `db/schema.sql` |

Cut order if time runs out (first cut first): TWA / dApp Store packaging → `TopWins` → disputes UI → viewer-added options →
`WheelInstant` → story tiers other than "Supporters ≥ $X". Never cut: escrow, refunds, `WheelElimination` with VRF,
profile + tip + gated stories, deployment, README, faucet.

## Manual actions

Things that cannot be scripted (accounts, logins, approvals):

- [ ] **Approve the first push**: create the public GitHub repository and push (`gh repo create ... --public --source . --push`).
- [ ] **Top up devnet SOL** for `6v8Wy9TEhfZXzdXVspXYs7bh42N7B7z9jALkz83yxKoC` at https://faucet.solana.com (GitHub login): +5–10 SOL.
      The program holds 2.34 SOL of rent; every upgrade temporarily needs the same again, and seeding demo data + sponsoring
      test wallets needs ~0.5 SOL. CLI airdrops are rate-limited.
- [ ] **Confirm the exact submission deadline hour (UTC)** from the hackathon dashboard.
- [ ] **Supabase project** (free tier): create it and put `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
      `SUPABASE_SERVICE_ROLE_KEY` and the pooled Postgres connection string `DATABASE_URL` into `.env.local`. Needed for the cloud deploy only.
- [ ] **Vercel project**: import the repository, root directory `app/`, add the env variables (list will be in the README).
- [ ] **Record the demo video** (< 3 min, script in `docs/demo-script.md`) and fill in the submission form.
- [ ] Check before kickoff whether partner tracks (Supabase, Solana Mobile, …) were announced and opt in.
- [ ] Before the first push, decide whether the local-tooling entries of `.gitignore` should move to `.git/info/exclude`
      (same effect on this machine, but the file names are not published with the repository).
- [ ] For the cloud: generate `SESSION_SECRET` and a dedicated low-balance faucet keypair (`FAUCET_SECRET_KEY`), see `.env.example`.

Devnet budget: deployer holds ~2.43 SOL (26 Nov). A program upgrade needs ~2.35 SOL for the buffer, so keep seeding
light until the wallet is topped up.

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

