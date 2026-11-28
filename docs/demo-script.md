# Demo video script

Target length **2:40** (hard limit of the hackathon: under 3:00). Everything on screen is the real app on
devnet; no slides. Record at phone width for the feed and stories (the app is mobile-first) and at desktop
width for the wheel and the Explorer.

## Before recording

0. Record on the live app: **https://vouch-psi-six.vercel.app**. A fresh browser profile shows the
   "Try Vouch in 30 seconds" card with the demo wallet already connected; that card is the opening shot.
1. Fresh demo content: `SEED_APP_URL=https://vouch-psi-six.vercel.app pnpm script seed stories` on the day
   (stories live 24 hours; the rest of the seed is already on production).
2. Accounts. The demo wallet carries three accounts ("Demo 1" to "Demo 3"); switch between them in the
   wallet panel, or keep two browsers side by side for cleaner cuts (each browser gets its own three).
   - **Creator**: "Demo 1", with a username and test funds from the Faucet page.
   - **Supporter**: "Demo 2", with test funds. It must **not** have supported `@nova` yet (her locked
     story is the unlock scene).
   - **Blink**: Phantom on devnet with test USDC (connect it to the app once and use the Faucet page), and
     `https://dial.to/?action=solana-action:<app>/api/actions/contribute/<post>&cluster=devnet` open in a tab.
     The link is in the app under **Share → Blink** on any post.
3. As the creator, prepare one auction in advance so the wheel scene does not start from an empty form:
   title "Which game do I finish next on stream?", four options, deadline 10 min. Back three of the options
   from the supporter account with different amounts ($50, $20, $5) and one from a third account ($125).
4. Have a small picture ready on disk to use as the proof file.
5. Close the wallet panel, clear old toasts, zoom the browser to 100%.

No scene needs waiting for a deadline: a funded promise can be delivered early, and the creator can spin the
wheel as soon as two options are backed.

Pace: the voice-over is about 290 words for 160 seconds. Read it at a calm two words a second; the feed
and wheel scenes carry the rest.

## Shots

| Time | Screen | What happens | Voice-over |
|---|---|---|---|
| 0:00 – 0:10 | Feed, phone width, fresh browser | The tour card: the demo wallet is already connected. Tap **Get 1,000 test USDC**: the step ticks itself off. Scroll to a card with a picture. | "Online, a promise for money is just a sentence. On Vouch the money sits in escrow on Solana. Thirty seconds, no install: the wallet is here, test money is one tap." |
| 0:10 – 0:24 | Feed | Scroll one card, press **Support**: the sheet opens. Point at "What happens to your money". Send $5. Toast with the Explorer button. | "Every card shows the money first. Before I sign, the app tells me exactly what happens to it. This one is all-or-nothing: if the goal is missed, I take it back myself." |
| 0:24 – 0:40 | dial.to tab, then a post's **Pay with phone** | The post rendered as a Blink: press **$5**, Phantom confirms. Then the same post's Solana Pay QR. | "Every post is also a Blink, and a Solana Pay QR for a phone. Same transaction, built by the same code, wherever it is paid from." |
| 0:40 – 1:02 | Creator: Create → Promise | Title "I'll ship the landing page by Friday", goal $20, bond 10%. Publish. Cut to supporter: **Fund this promise**, $20. | "A promise costs the creator something. I lock a bond with it. Supporters' money stays in escrow until I prove the work." |
| 1:02 – 1:22 | Creator: post page | **Submit proof**: pick the file, submit. The SHA-256 appears. Cut to supporter: **Check the file against this hash** → "Matches". **Approve proof**. Cut to creator: **Claim $22**. | "I upload the proof. Its hash goes on-chain, so the file cannot be swapped later. My supporter checks it and approves. Escrow and bond are released. Had I failed, they would get everything back, plus my bond." |
| 1:22 – 1:30 | Creator profile | "1/1 promises kept", "$… received on-chain" | "And it is written to my on-chain profile. That reputation is not ours to edit." |
| 1:30 – 2:05 | Creator: the prepared auction, desktop width | Options with amounts. Press **Spin the wheel**. "Asking the oracle". Rounds: an option is knocked out each round. Winner. "Provably fair: verified in your browser". Open **Show every draw**, then the oracle transaction in the Explorer. | "Streamers love wheel auctions. Fans pay to push their option. Here the wheel is not an animation I control. One transaction freezes the auction and asks a VRF oracle for randomness. The program computes every knock-out on-chain; the page only replays it, and re-computes it to prove it. All the money goes to the creator. It is a paid vote, not a bet." |
| 2:05 – 2:28 | Supporter: feed, phone width | Tap `@nova`'s ring with the lock. First story plays. Second is blurred: "Supporters only $5". **Tip $5 to unlock**, send. The story opens. | "Stories work like you expect, with one difference. This one is for supporters above five dollars. The program keeps a running total of what I gave this creator, and the server reads it from the chain. I tip five dollars… and it opens." |
| 2:28 – 2:40 | Post page → **Escrow vault** link → Explorer; then the wordmark | The vault token account with its balance. | "Every dollar is in an account you can open in the Explorer. Escrow, bonds, verifiable randomness. Vouch: support people, not promises." |

## Extra shots, if there is time

- **Live updates**: two windows on the same post; back it in one, the other's total moves within a
  second (Supabase Realtime). The right column's **Live on-chain** shows the payment with its Explorer link.
- **Back to the tour card**: after the Support, Blink and story scenes its steps are ticked, each with
  **Transaction**.
- **The ⋯ menu** of a card: save, hide with Undo, not interested, report.

## If something goes wrong on the day

- **The oracle is slow.** The callback normally lands in one or two seconds. If it has not after 150
  seconds, the page offers to ask again. Record the wheel scene first, so there is time for a second take.
- **A story is already unlocked** for the supporter account: use the third demo account, or raise the
  threshold by posting a new story as a creator.
- **Faucet says "claimed recently".** Test USDC is limited to one claim per wallet every 10 minutes; SOL
  top-ups are not. 1,000 USDC is enough for the whole script.
- **Blink tab shows an error.** dial.to must be able to reach the app over the internet: use the deployed URL,
  not localhost.
