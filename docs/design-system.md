# Design system

The visual layer of Vouch: what was measured on solana.com, what the first version of the app did
differently, and the rules the current design follows.

- [Reference: what solana.com does](#reference-what-solanacom-does)
- [Where the first version went wrong](#where-the-first-version-went-wrong)
- [The system](#the-system)
- [Components](#components)
- [Budgets: gradient and slant](#budgets-gradient-and-slant)
- [Second pass: first impression, kinds and live light](#second-pass-first-impression-kinds-and-live-light)

## Reference: what solana.com does

Measured on 27 Nov 2026 in a desktop viewport (1280 × 800) and a phone viewport (375 × 812), from the
computed styles of the home page, `/ecosystem` and `/wallets` (the wallet directory is the closest thing
on the site to a product screen: filters, tabs, a view switch, a card grid). Only the visual language is
borrowed. No logo, illustration, photo or sentence of the site is used.

### Surfaces and colour

| What | Value |
|---|---|
| Page | `#000000`; product-like pages sit on a barely lifted `#0a0a0c` |
| Raised surface (search field, segmented track, selected view button) | `#131318` |
| Hairline | `rgba(236, 228, 253, 0.12)`: white with a breath of lavender |
| Stronger hairline (outline buttons, icon buttons) | `rgba(236, 228, 253, 0.20)` |
| Text | `#ffffff`, long copy at 80% white |
| Secondary text | `#ababba`; navigation at 64% white; footers at 55–70% white |
| Purple | `#9945ff`, used for eyebrow dots, step numbers and glows |
| Green | `#14f195`, used as the colour of *state*: the selected tab, a live dot, a count |
| Highlights | lavender `#ca9ff5`, green `#55e9ab`, blue `#6693f7`, orange `#f48252`, gold `#ffc526`, lime `#cff15e`, one per category icon |

There are no drop shadows on cards and no glass panels in the content. Blur appears twice: on the sticky
navigation (`rgba(0,0,0,.8)` + `blur(24px) saturate(1.5)` + a hairline below) and on tiles that lie on
artwork (`rgba(236,228,253,.12)` + `blur(8px)`).

### Typography

Two families: a neutral grotesque (ABC Diatype, a commercial face) and its semi-mono companion for
labels. Everything is sentence case except the mono labels.

| Role | Desktop | Tablet | Phone | Weight | Tracking |
|---|---|---|---|---|---|
| Hero claim | 88 / 88 | 56 / 56 | 40 / 44 | 500, continuation line 300 | −0.03em |
| Section heading | 64 / 72 | 40 / 44 | 32 / 40 | 500 + 300 | −0.04em |
| Sub-heading | 48 / 52 | 40 / 52 | 28 / 36 | 500 or 300 | −0.03em |
| Card heading | 36 / 44 | 32 / 40 | 18 / 24 | 500 | −0.03em |
| Item title | 24 / 32 | 24 / 32 | 16 / 24 | 500 | −0.02em |
| Lead paragraph | 24 / 32 | 24 / 32 | 18 / 24 | 500, `#ababba` | −0.02em |
| Body | 18–20 / 1.33–1.5 | 18 | 16 | 400 | −0.01em |
| Small body | 16 / 24 | 16 | 14 / 20 | 400 | −0.01em |
| Big figure | 40 / 40 | | | 300 | 0 |
| Figure caption | 18 / 24 | 18 | 16 | 500 | 0 |
| Mono label | 11–14 | | | 400–500, uppercase | +0.08em to +0.16em |
| Mono count next to a label | 9 | | | 400, uppercase | +0.14em |

Three habits carry the look:

1. **Two weights in one headline.** The claim is set in 500, its continuation in 300
   ("Meet … / Build …"). Nothing is bold.
2. **Tight display, loose labels.** Headings are tracked in by 3–4%, mono labels out by 8–16%.
3. **Mono uppercase is the label voice**: eyebrows with a small purple dot in front, category names in
   tables, counts, footer column titles, step numbers ("01") followed by a hairline that fades out.

### Buttons

| Kind | Shape | Fill | Label | Height |
|---|---|---|---|---|
| Primary | pill (`9999px`) | white, or a warm `#f2f0ea` | black, 18px / 500, −0.01em | 48 |
| Primary with arrow | pill | white | black; a black 32px disc with a white arrow at one end | 48 |
| Secondary | pill | transparent, 1px `rgba(236,228,253,.2)` | white, 18px / 500 | 48 |
| Small | pill | black or outline | white, 16px / 400 | 32–36 |
| Icon button | circle 48px, or 36px square with `8px` radius | transparent or 6% white, 1px border | white 70% | |
| Navigation link | pill | none; 8% white on hover | 15px / 400, 64% white, white on hover | 36 |

One primary button per section, at most. Everything else is an outline or plain text. Green and the
gradient are never used as a button fill.

### Filters, tabs, switches (the wallet directory)

- **Category tabs**: a row of equal rectangular cells between two hairlines, divided by hairlines, 52px
  high, label 13px / 500 with a 9px mono count. The selected cell gets a 7% green tint and a 2px green
  line on its top edge. No radius.
- **Scope switch**: a pill-shaped track (`#131318`, hairline, 4px padding) with two 40px choices; the
  selected one is a `#f2f0ea` pill with black text.
- **Quick filters**: outline pills, 13px, a mono count after the label, scrolling sideways on phones.
- **Search**: 48px, `#131318`, hairline, no radius, 16px text.
- **View switch**: two adjacent cells inside one hairline box, icon + 13px label on desktop, icon only on
  phones; the selected cell is `#131318` with white text, the other is grey.
- **Checkbox lists**: 16px squares, 14px labels, mono counts on the right.

### Cards and grids

- Repeating items are **cells of one grid**, not floating cards: the grid has the hairline colour as its
  background and a 1px gap, each cell is black. Cell padding 24–32px.
- A card that stands alone has a `12px` radius, a `rgba(255,255,255,.1)` border that goes to `.25` on
  hover, and a black fill. Media has an `8–12px` radius. Date chips: `4px` radius, 12% lavender-white.
- Row lists (news): 64px rows, hairlines between, a 28px round number chip, title, mono category at the
  end; the row gets a 1.2% lighter background on hover.

### Gradient and artwork

The purple-to-green gradient never touches a control. It lives in:

- the artwork behind a hero (soft radial glows, e.g. `radial-gradient(70% 70% at 78% 22%, rgba(153,69,255,.55), transparent 60%)`, faded to black at the bottom);
- 1px lines: a vertical rule next to a paragraph, the line after a step number;
- media thumbnails.

The parallelogram exists only inside the logo and in illustrations. No control, tag, avatar or divider is
slanted.

### Layout and motion

- Container up to 1536px with 20 / 32 / 40px side padding; sections are separated by hairlines and
  40–96px of space, not by boxes.
- Left-aligned text; two-column section headers (heading left, short paragraph or controls right).
- Hover is a colour change over `200ms cubic-bezier(.4, 0, .2, 1)`: text to white, border brighter,
  background 8% white. Nothing scales or lifts. One reveal animation per section on first scroll.

## Where the first version went wrong

The first version was built from the brand kit (purple, green, the gradient, the parallelogram of the
logo) rather than from the site, and pushed each of those further than the site does.

| Topic | First version | solana.com | Redesign |
|---|---|---|---|
| Shape | every control a parallelogram: buttons, chips, tags, segmented, avatars, badges, progress | pills for actions, rectangles and 4–12px radii for data, slant only in the logo | pills and small radii; the slant is kept in two places (below) |
| Primary action | green slanted fill, used several times per screen | one white pill | one white pill per screen |
| Secondary actions | grey slanted fills, as loud as the primary | outline pill or plain text | outline pill, ghost text |
| Selected state | white slanted fill everywhere | green line or dot, or a single light pill | green underline for tabs, a quiet raised pill for switches |
| Type | Archivo, expanded (118–122%), weight 750 | a normal-width grotesque, 500 and 300, tight tracking | Geist 500 / 300 / 400, −0.03em display |
| Labels | bold sans in slanted boxes | mono, uppercase, tracked out | mono uppercase micro-labels with a dot |
| Gradient | progress bars, story rings, headlines, the mark | artwork and 1px lines only | story rings, funding progress, the wheel, the mark |
| Hairlines | 10% white | 12% lavender-white | 12% lavender-white |
| Post artwork | a large slanted shape in a flat colour | soft radial glows | radial glow in the colour of the kind |

## The system

### Tokens (`app/src/app/globals.css`)

| Token | Dark | Dimmed | Use |
|---|---|---|---|
| `--color-bg` | `#000000` | `#14141a` | page |
| `--color-section` | `#0a0a0c` | `#191920` | cards, cells, empty states |
| `--color-elev` | `#131318` | `#20202a` | sheets, menus, fields |
| `--color-elev-2` | `#1b1b22` | `#292934` | raised controls |
| `--color-elev-3` | `#26262f` | `#343441` | hover of raised controls, selected switch |
| `--color-line` | `rgb(236 228 253 / .12)` | `/ .14` | hairlines |
| `--color-line-strong` | `rgb(236 228 253 / .20)` | `/ .26` | outline buttons, fields |
| `--color-ink` | `#ffffff` | `#f5f5fa` | text |
| `--color-muted` | `#ababba` | `#b6b6c4` | secondary text |
| `--color-faint` | `#85858f` | `#9c9ca8` | tertiary text, labels (at least 4.5:1 on every surface) |

Brand colours are the same in both themes: purple `#9945ff`, soft purple `#c4a1ff` (small text), green
`#14f195`, magenta `#dc1fff`, danger `#ff5c7a`, warning `#ffc24b`.

Radii: `4px` tags, `8px` fields and small controls, `12px` tiles, `16px` cards, panels and sheets,
`9999px` actions and chips.

Utilities that carry the look: `eyebrow` (the label voice), `display` and `stat` (type), `cells` (a grid
whose cells are divided by hairlines; set `--cell-bg` when it lies on a surface), `chrome` (the blurred
bar), `on-media` (a label on a picture), `slant-end` (the cut of the funding bar).

### Type

Geist for text and Geist Mono for labels, addresses and hashes. Geist was drawn with ABC Diatype among
its stated influences, has the same plain Swiss construction, and covers Latin and Cyrillic in one
family, so English and Russian are finally set in the same typeface.

| Utility | Definition | Use |
|---|---|---|
| `display` | 500, −0.03em, line-height 1.05 | headings, titles |
| `font-light` inside a `display` | 300 | the second half of a two-weight headline |
| `stat` | 500, −0.04em, line-height 1, tabular figures | money, percentages, counts |
| `eyebrow` | mono, 11px, uppercase, +0.1em, 500 | eyebrows, table headers, tags |
| body | 400, 15–16px, −0.005em | copy |

Numbers stay the loudest thing on a screen: they are the largest type in every card and panel, and now
the only large type that is not a title.

### Hierarchy rules

1. **One primary action per screen** (white pill). The next most important action is an outline pill;
   everything else is text.
2. **State is green, action is white, brand is the gradient.** Green marks what is selected, live or
   settled. It is never a button.
3. **Data sits in hairline grids**, not in filled boxes: stats, option lists, supporters, settings rows.
4. **Labels whisper**: mono, uppercase, grey.

## Components

| Component | Before | After |
|---|---|---|
| `Button` primary | green parallelogram | white pill, optional arrow disc |
| `Button` secondary | grey parallelogram | outline pill |
| `Button` ghost | grey text | grey text, white on hover |
| `Button` danger | red parallelogram | solid red pill to confirm something that cannot be undone; a red outline when the choice sits next to the primary action |
| `Chip` | parallelogram toggle | outline pill; selected is a white pill |
| `Tag` | slanted colour box | 4px-radius mono label, tone carried by a dot and the text colour |
| `Segmented` | row of parallelograms | pill track with a raised selected pill; the compact one is an icon pair in a hairline box |
| `Progress` | 10px slanted bar | 6px rounded track; the fill keeps a slanted end and reveals the gradient from purple to green |
| `Avatar` | parallelogram | circle; story ring is a gradient circle |
| `Sheet` | square panel | 16px top corners, hairline, same drag behaviour |
| Fields | square, strong border | 8px radius, 4% white fill, hairline, white border on focus |
| Feed filters | seven parallelogram chips | underlined tabs for the kind, one menu for the order, an icon pair for the layout |
| "Add story" | separate parallelogram | a dashed ring of the same size as the story rings |
| Devnet badge | slanted box | mono label with a green dot |
| Wallet button | slanted box | outline pill: balance, hairline, short address |
| Section tabs (feed scope, profile) | heavy underlined headings | two weights of one title: the open tab in 500, the rest in 300, with the width of the heavier state reserved |
| Post artwork | a large slanted shape in a flat colour | a soft glow in the colour of the kind under a faint dot screen |
| Preview cards (Blinks, link previews) | the slanted block and slanted tag | the same glow, a pill for the kind, a round avatar in the story ring |
| Feed introduction | none: the feed opened on stories and a checklist | the claim, one sentence of how it works and the three kinds as filters, over a live aurora; hidden for good with ×  |
| "Try Vouch in 30 seconds" | a six-row list, open | folded by default: six progress segments and the next step with its one button |
| Feed card | the kind as grey text; likes between the title and the money | the kind in its colour first; money, then its terms (bond, all-or-nothing, wheel mode, supporters, time left), then the actions |
| Profile figures | one line of small text | four large figures with captions; each still opens its explanation |
| Tab bar "Create" | a plain tab | its icon on a small white pill |
| Wheel | slices mixed in OKLCH (neon blue and cyan in the middle) | slices mixed like the gradient itself (sRGB), depth shading, a rim with studs, rays behind the winner |

## Budgets: gradient and slant

**Gradient (purple → green), five places:** stories (the ring around unseen ones and the lock of a
supporter-only story), the fill of the funding bar of the post in focus, the wheel (its slices are steps
of the gradient, and "Spin" is the one button that wears it), the mark in the wordmark, and light
(the aurora behind the feed introduction and the faucet, the rays behind a winner and over a story that
just opened). Nowhere else: not on other buttons, headings, borders or tags.

**Slant, two places:** the wordmark's mark, and the cut end of the funding progress fill. Avatars, tags,
buttons, chips and dividers are orthogonal or round.

Both themes (Dark and Dimmed), both languages, the collapsible rail, the settings and reduced motion
work exactly as before: the redesign changes tokens, shared primitives and class names, not behaviour.

## What the checks found

The redesign was put through the same worst-case data as the first version (80-byte titles without a
space, nine-figure amounts, 20-character usernames, right-to-left and CJK names, sixteen options, empty
and single-item lists), at 1280, 375 and 320 px, in both themes and both languages.

- **Mono uppercase is wide.** A kind tag and a countdown no longer share a 140px tile, and with a long
  title and a wrapped amount the tile cut its last line at 320px. Tiles are now a little taller on
  phones (10:13), keep two lines of title, and the time left gives way on the narrowest ones.
- **Two weights, two widths.** A light word is narrower than a medium one, so choosing a title tab
  nudged its neighbour. Each tab now reserves the width of its heavier state.
- **A vendor prefix written by hand** made the build keep only the prefixed `backdrop-filter`, which
  Chromium ignores: the sticky bar had no blur. Only the standard property is written now.
- Smaller things: a skip link for the keyboard, explicit colours for the platform's sort menu, a hover
  state in the tab bar, a round placeholder for a loading avatar.

Deliberate departures from common checklists: headings and buttons are in sentence case, as on the
reference; and the feed's filters still live in component state rather than in the URL, which is
behaviour, not appearance.

## Second pass: first impression, kinds and live light

Looked at again on 28 Nov with fresh eyes, as a first-time visitor on a computer and on a phone, next
to solana.com, Phantom and the social apps whose structure Vouch borrows. What did not work:

- **Nothing said what Vouch is.** The feed opened on story rings and a checklist. It now opens on one
  claim and one sentence of how the money works, with the three kinds of post as the way in.
- **The three kinds looked the same.** "Ask", "Promise" and "Auction" were grey words in small print.
  Each kind now has one colour, used for its icon only: asks purple (`--color-kind-ask`), promises
  green (`--color-kind-promise`), auctions magenta (`--color-kind-auction`) — the same colour as its
  glow in the grid and on the post page (the compact rows had asks and promises the other way round).
- **The card read in the wrong order.** Likes and comments sat between the title and the money. Now:
  what it is for, how far it got and on what terms (a bond, all-or-nothing, the wheel mode, how many
  supporters, the time left), and only then the social actions.
- **Small breakages:** the phone title row was 15px wider than a 390px screen; the floating wallet
  covered the top of the money panel on post pages; the checklist filled a phone's whole first screen;
  the wallet pill broke its address over two lines at 320px; the profile's actions wrapped to a
  second row on phones.

### Live light (shaders)

Three scenes from the `shaders` package (MIT; only free components: `Aurora`, `SunBurst`,
`Vignette`, `FilmGrain`), in `components/ui/shader-backdrop.tsx`:

| Where | Scene | When |
|---|---|---|
| Feed introduction, faucet | aurora in purple, green and violet, rising from the top right | always, while on screen |
| Wheel | green rays on a violet dusk behind the wheel | once a winner is on-chain |
| Story viewer | the same rays as a short flash | when a supporter-only story opens on screen |

Rules, all enforced by the one component:

- **Never required.** Every scene has a CSS version of the same light underneath; it is what shows
  without WebGPU (checked with `navigator.gpu` and an adapter request), when the GPU gives up later,
  under reduced motion (the system setting or the one in Settings), with Save-Data, and while the
  shader compiles. The canvas fades in over it.
- **Cheap.** Generators and per-pixel filters only (no blur or glass passes), drawn at half resolution
  and scaled up (soft light looks the same and costs a quarter of the pixels), nothing mounted before
  the element is near the screen, and the engine pauses a canvas that scrolls away.
- **Loaded on demand.** The engine is a separate chunk that only browsers able to run it download.
- **Quiet.** The package's telemetry is switched off (`disableTelemetry`), and the canvas is hidden from
  assistive technology.
