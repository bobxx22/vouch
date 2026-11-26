# Progress journal

Working log for the Dev3pack Global Hackathon build (27–29 Nov 2026). Updated after every finished step so work
can resume after an interruption: read this file first, then `git status` and `git log -5`.

## Status

- **Current phase:** 1 — on-chain program
- **Last finished step:** repository scaffold, toolchain check, architecture decisions
- **Next step:** program state + instructions (escrow, bond, supporter stats, auction + VRF), LiteSVM tests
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
| Program ID | `BtDABTrFMY6h2XjnbdcLVLfmTBM9CrCs8Hw6T6L4iCtk` (not deployed yet) |
| Deployer / admin | `6v8Wy9TEhfZXzdXVspXYs7bh42N7B7z9jALkz83yxKoC` |
| Test USDC mint | — |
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

## Plan

| Phase | Scope | Estimate | State |
|---|---|---|---|
| 0 | Toolchain, decisions, scaffold | 1 h | done (26 Nov) |
| 1 | Program: config, faucet, profiles, asks, promises (bond, proof, votes, disputes), auctions (3 modes, VRF), tips, supporter stats; LiteSVM tests; devnet deploy; generated TS client | 6–8 h | in progress |
| 2 | Web core: wallet, sign-in, feed with swipes, create post, contribute, refund, claim, faucet page, profile, follow, tip | 8–10 h | — |
| 3 | Auction UI: options, live totals, wheel (elimination → instant → top wins), fairness verification | 4–5 h | — |
| 4 | Stories with supporter gating, full promise flow UI, Blinks (Solana Actions) | 6–7 h | — |
| 5 | Supabase + Vercel, seed data, README, architecture doc, demo script, security + UI stress passes | 6 h | — |

Cut order if time runs out (first cut first): TWA / dApp Store packaging → `TopWins` → disputes UI → viewer-added options →
`WheelInstant` → story tiers other than "Supporters ≥ $X". Never cut: escrow, refunds, `WheelElimination` with VRF,
profile + tip + gated stories, deployment, README, faucet.

## Manual actions

Things that cannot be scripted (accounts, logins, approvals):

- [ ] **Approve the first push**: create the public GitHub repository and push (`gh repo create ... --public --source . --push`).
- [ ] **Confirm the exact submission deadline hour (UTC)** from the hackathon dashboard.
- [ ] **Supabase project** (free tier): create it and put `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
      `SUPABASE_SERVICE_ROLE_KEY` and the pooled Postgres connection string `DATABASE_URL` into `.env.local`. Needed for the cloud deploy only.
- [ ] **Vercel project**: import the repository, root directory `app/`, add the env variables (list will be in the README).
- [ ] **Record the demo video** (< 3 min, script in `docs/demo-script.md`) and fill in the submission form.
- [ ] Check before kickoff whether partner tracks (Supabase, Solana Mobile, …) were announced and opt in.

## Hackathon rules checked (hack.dev3pack.xyz/faq, 26 Nov)

- Building before kickoff is allowed for Solana projects; the README must be transparent about before vs. during.
- Open source is mandatory. Devnet program addresses are accepted.
- Demo video strictly under 3 minutes, real product. Submission: name, one-liner, description, program address, images, video, repo, live link, team.
- Judging: Product + Technical rubrics; top 100 get code inspection, founder-market fit and live demo verification.

## Log

- **26 Nov, 06:00** — Toolchain verified (anchor 1.2.2, solana 4.3.2, rustc 1.100 host / 1.89 workspace, node 26, pnpm 12).
  Devnet balance 5 SOL. VRF provider and data storage chosen. Anchor workspace scaffolded, program keypair backed up.
