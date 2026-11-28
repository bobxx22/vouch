import type {
  AuthorDto,
  CommentDto,
  PostDto,
  ProfileDto,
  StoryDto,
  StoryTrayItem,
  SupporterDto,
} from "@/lib/shared/types";

/**
 * Development-only stand-ins for the API, used to stress the interface with the worst data
 * the system can legitimately hold: the longest title the program accepts, sixteen options
 * with 32-byte labels, nine-figure amounts, one-letter names, missing avatars, right-to-left
 * and CJK text, empty lists, counts of exactly one. Ukrainian runs through all of it (names,
 * titles, options, comments, stories): Cyrillic is two bytes a letter, so the byte limits bite
 * at half the length, and its long compound words have no hyphen to break on.
 *
 * Switched on from the small "Data" control that development builds show at the bottom of the
 * page. The values enter where real data does (the API client), so every screen renders them
 * with its real components. Never bundled in production: the API client only imports this
 * file behind a development check.
 */

export type FixtureMode = "worst" | "empty" | "one";

const NOW = Math.floor(Date.now() / 1000);
const DAY = 86_400;
const usd = (value: number) => BigInt(Math.round(value * 1e6)).toString();

// Well-known program and sysvar addresses: valid, and obviously nobody's wallet.
const WALLETS = [
  "SysvarRent111111111111111111111111111111111",
  "SysvarC1ock11111111111111111111111111111111",
  "Vote111111111111111111111111111111111111111",
  "Stake11111111111111111111111111111111111111",
  "Config1111111111111111111111111111111111111",
  "ComputeBudget111111111111111111111111111111",
];
const POSTS = [
  "AddressLookupTab1e1111111111111111111111111",
  "BPFLoaderUpgradeab1e11111111111111111111111",
  "Ed25519SigVerify111111111111111111111111111",
  "KeccakSecp256k11111111111111111111111111111",
  "Sysvar1nstructions1111111111111111111111111",
  "SysvarS1otHashes111111111111111111111111111",
  "SysvarStakeHistory1111111111111111111111111",
];

const AUTHORS: AuthorDto[] = [
  {
    wallet: WALLETS[0]!,
    username: "aleksandra_wisniewsk", // 20 characters: the longest username
    displayName: "Aleksandra Wiśniewska-Kowalczyk-Montgome", // 40: the longest display name
    avatarUrl: null,
  },
  // No profile at all: the handle falls back to the address.
  { wallet: WALLETS[1]!, username: null, displayName: null, avatarUrl: null },
  // Ukrainian, at both limits: 20 characters of username, 40 of display name.
  {
    wallet: WALLETS[2]!,
    username: "oleksandra_kovalenko",
    displayName: "Олександра Нечуй-Левицька-Квітка-Основ'я",
    avatarUrl: null,
  },
  {
    wallet: WALLETS[3]!,
    username: "yamada_taro_gaming_x",
    displayName: "山田 太郎 🎮🔥 ゲーム実況チャンネル",
    // A link that does not resolve: the avatar must not turn into a broken-image icon.
    avatarUrl: "/api/media/file/does-not-exist.jpg",
  },
  { wallet: WALLETS[4]!, username: "abdulrahman_alfaisal", displayName: "عبد الرحمن الفيصل", avatarUrl: null },
  { wallet: WALLETS[5]!, username: "ngoc_anh", displayName: "Nguyễn Thị Ngọc Ánh", avatarUrl: null },
];

/** The shortest identity there is, for the "one of everything" state. */
const JO: AuthorDto = { wallet: WALLETS[2]!, username: "jo_", displayName: "Jo", avatarUrl: null };

/** 64 Ukrainian letters in one stretch, with nowhere to break. */
const UNBROKEN_UK = "Рентгеноелектрокардіографічногодослідженнясерцевосудинноїсистеми";

const LONG_DESCRIPTION = [
  `Клініка надіслала кошторис сьогодні вранці. ${UNBROKEN_UK}, і це одне слово, яке ніде не переноситься саме.`,
  "The clinic sent the estimate this morning: https://example-veterinary-hospital-group.example.com/estimates/2026/11/patient/4471-miso/orthopaedic-surgery-and-aftercare?version=3&currency=usd&utm_source=share",
  "Wszystkiesprawozdaniafinansoweorazzałącznikisądostępnewjednymbardzodługimdokumenciebezspacji, which is one word and cannot wrap anywhere on its own.",
  "Everything is itemised. ".repeat(40).trim(),
].join("\n\n");

function post(index: number, overrides: Partial<PostDto>): PostDto {
  return {
    address: POSTS[index % POSTS.length]!,
    creator: AUTHORS[index % AUTHORS.length]!.wallet,
    id: String(index),
    kind: "ask",
    status: "active",
    storedStatus: "active",
    fundingMode: "allOrNothing",
    goalAmount: usd(100),
    raisedAmount: usd(35),
    claimedAmount: "0",
    refundedAmount: "0",
    supporterCount: 3,
    createdTs: NOW - 3600,
    deadlineTs: NOW + 3 * DAY,
    title: "A post",
    contentHash: "0".repeat(64),
    bondAmount: "0",
    deliverByTs: 0,
    reviewSecs: 0,
    reviewDeadlineTs: 0,
    proofHash: "0".repeat(64),
    proofTs: 0,
    approveAmount: "0",
    disputedBy: null,
    disputeTs: 0,
    bondSlashed: false,
    bondReturned: false,
    spinRequestedTs: 0,
    lastSpinTs: 0,
    author: AUTHORS[index % AUTHORS.length]!,
    likes: 0,
    comments: 0,
    ...overrides,
  };
}

const SIXTEEN_OPTIONS = [
  ["The Legend of Zelda: Tears of th", 1_000_000], // 32 bytes: the longest label
  ["Baldur's Gate 3 (honour mode)", 250_000.5],
  ["Pneumonoultramicroscopicsilicovo", 99_999.99],
  ["Найдовшийваріант", 77_777.77], // 16 Cyrillic letters are the same 32 bytes
  ["Hades II", 12_345.67],
  ["エルデンリング", 9_000],
  ["Ведьмак 3: Дикая", 4_200],
  ["Celeste", 512],
  ["Outer Wilds", 256],
  ["Factorio: Space Age", 128],
  ["Hollow Knight: Silksong", 64],
  ["Disco Elysium", 32],
  ["Balatro", 8],
  ["Noita", 1],
  ["A", 0.01], // the smallest contribution the program accepts
  ["Nobody backed this one", 0],
] as const;

const WORST_POSTS: PostDto[] = [
  post(0, {
    // 80 bytes with no space to break on: the longest title the program stores.
    title: "Pneumonoultramicroscopicsilicovolcanoconiosis-research-fundraiser-2026-part-two!",
    goalAmount: usd(9_999_999_999.99),
    raisedAmount: usd(1_234_567_890.12),
    supporterCount: 1_284_001,
    deadlineTs: NOW + 179 * DAY + 23 * 3600,
    likes: 98_765,
    comments: 4_321,
    content: { description: LONG_DESCRIPTION, media: [] },
  }),
  post(1, {
    kind: "promise",
    status: "inReview",
    // 77 of the 80 bytes a title may have, opening with a 30-letter Ukrainian word.
    title: "Рентгеноелектрокардіографічний збір: біг",
    goalAmount: usd(500),
    raisedAmount: usd(500),
    bondAmount: usd(50),
    supporterCount: 1,
    deliverByTs: NOW + DAY,
    reviewSecs: 3 * DAY,
    reviewDeadlineTs: NOW + 2 * DAY,
    proofTs: NOW - DAY,
    proofHash: "ab".repeat(32),
    approveAmount: usd(120),
    content: { description: "", media: [] },
  }),
  post(2, {
    kind: "auction",
    title: "Which game do I finish next on stream? 🎮🔥 Chat decides, the wheel knocks out",
    goalAmount: "0",
    raisedAmount: usd(SIXTEEN_OPTIONS.reduce((sum, [, amount]) => sum + amount, 0)),
    supporterCount: 9_999,
    auction: {
      mode: "wheelElimination",
      allowViewerOptions: true,
      minContribution: usd(1),
      newOptionMin: usd(5),
      options: SIXTEEN_OPTIONS.map(([label, amount], index) => ({
        label,
        amount: usd(amount),
        backers: amount === 0 ? 0 : index === 12 ? 1 : 1000 - index * 60,
      })),
      settledTs: 0,
      randomness: "0".repeat(64),
      winnerIndex: 255,
      eliminationOrder: [],
    },
  }),
  post(3, {
    // The other extreme: one letter, one cent, one supporter.
    author: JO,
    creator: JO.wallet,
    title: "A",
    fundingMode: "keepWhatYouRaise",
    goalAmount: usd(0.01),
    raisedAmount: usd(0.01),
    supporterCount: 1,
    deadlineTs: NOW + 59,
    content: { description: "k", media: [] },
  }),
  post(4, {
    kind: "promise",
    status: "failed",
    bondSlashed: true,
    title: "عبد الرحمن يعد بإنهاء الألبوم قبل نهاية الشهر",
    goalAmount: usd(300),
    raisedAmount: usd(300),
    refundedAmount: usd(120),
    bondAmount: usd(30),
    deadlineTs: NOW - 5 * DAY,
  }),
  post(5, {
    status: "cancelled",
    title: "Cancelled ask with a picture that no longer loads and a title that still runs long",
    raisedAmount: "0",
    supporterCount: 0,
    deadlineTs: NOW - DAY,
    content: {
      description: "",
      media: [{ key: "missing.jpg", url: "/api/media/file/missing.jpg", kind: "image", width: 4000, height: 300 }],
    },
  }),
  post(6, {
    kind: "auction",
    status: "succeeded",
    title: "Một cuộc bầu chọn đã kết thúc",
    goalAmount: "0",
    raisedAmount: usd(55),
    supporterCount: 2,
    deadlineTs: NOW - 3600,
    auction: {
      mode: "topWins",
      allowViewerOptions: false,
      minContribution: usd(1),
      newOptionMin: usd(5),
      options: [
        { label: "Lisbon", amount: usd(15), backers: 1 },
        { label: "Berlin", amount: usd(40), backers: 1 },
      ],
      settledTs: NOW - 1800,
      randomness: "0".repeat(64),
      winnerIndex: 1,
      eliminationOrder: [],
    },
  }),
];

const WORST_PROFILE: ProfileDto = {
  ...AUTHORS[0]!,
  // 240 characters, the limit, in Ukrainian, with one stretch that has nowhere to break.
  bio: `Збираю на добрі справи, бігаю марафони, веду стріми, трохи бухгалтерка. ${UNBROKEN_UK}. Чеки на все, завжди, без винятків, навіть на те, про що ніхто не питав. Питайте про що завгодно.`.slice(0, 240),
  links: [
    "https://example-veterinary-hospital-group.example.com/estimates/2026/11/patient/4471-miso/orthopaedic-surgery-and-aftercare?version=3&currency=usd&utm_source=share&utm_medium=profile&utm_campaign=autumn",
    "https://twitch.tv/aleksandra_wisniewska_kowalczyk_montgomery_official_channel",
    "https://x.com/a",
    "https://xn--80aaxitdbjk.xn--p1ai/%D0%BF%D1%80%D0%BE%D1%84%D0%B8%D0%BB%D1%8C",
  ],
  onChain: true,
  createdTs: NOW - 400 * DAY,
  postCount: 9_999,
  totalReceived: usd(1_234_567_890.12),
  totalTips: usd(98_765.43),
  asksFunded: 4_321,
  promisesKept: 128,
  promisesBroken: 3,
  auctionsHeld: 5_678,
  followers: 1_284_001,
  following: 12,
  closed: false,
};

const EMPTY_PROFILE: ProfileDto = {
  ...AUTHORS[1]!,
  bio: null,
  links: [],
  onChain: false,
  createdTs: 0,
  postCount: 0,
  totalReceived: "0",
  totalTips: "0",
  asksFunded: 0,
  promisesKept: 0,
  promisesBroken: 0,
  auctionsHeld: 0,
  followers: 0,
  following: 0,
  closed: false,
};

const ONE_PROFILE: ProfileDto = {
  ...JO,
  bio: "k",
  links: ["https://x.com/a"],
  onChain: true,
  createdTs: NOW - DAY,
  postCount: 1,
  totalReceived: usd(1),
  totalTips: usd(1),
  asksFunded: 1,
  promisesKept: 1,
  promisesBroken: 1,
  auctionsHeld: 1,
  followers: 1,
  following: 1,
  closed: false,
};

const WORST_SUPPORTERS: SupporterDto[] = [
  { wallet: AUTHORS[0]!.wallet, amount: usd(1_000_000_000), author: AUTHORS[0]! },
  { wallet: AUTHORS[1]!.wallet, amount: usd(0.01), author: AUTHORS[1]! },
  { wallet: AUTHORS[2]!.wallet, amount: usd(987_654.32), author: AUTHORS[2]! },
  { wallet: AUTHORS[3]!.wallet, amount: usd(12_345.67), author: AUTHORS[3]! },
  { wallet: AUTHORS[4]!.wallet, amount: usd(1), author: AUTHORS[4]! },
];

const WORST_COMMENTS: CommentDto[] = [
  {
    id: "1",
    post: POSTS[0]!,
    // 500 characters, the limit, with a stretch that has nowhere to break.
    body: `${"Wszystkiesprawozdaniafinansoweorazzałącznikisądostępnewjednymdokumencie".repeat(2)} ${"and then some more words to fill the limit ".repeat(8)}`.slice(0, 500),
    createdAt: new Date((NOW - 30) * 1000).toISOString(),
    author: AUTHORS[0]!,
  },
  { id: "2", post: POSTS[0]!, body: "🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥", createdAt: new Date((NOW - 4000) * 1000).toISOString(), author: AUTHORS[1]! },
  { id: "3", post: POSTS[0]!, body: "بالتوفيق! سأدعم هذا المشروع حتى النهاية.", createdAt: new Date((NOW - 90_000) * 1000).toISOString(), author: AUTHORS[4]! },
  { id: "4", post: POSTS[0]!, body: "k", createdAt: new Date((NOW - 40 * DAY) * 1000).toISOString(), author: JO },
  {
    id: "5",
    post: POSTS[0]!,
    // The same limit in Ukrainian.
    body: `${UNBROKEN_UK}${UNBROKEN_UK} ${"а далі ще трохи слів, щоб заповнити ліміт ".repeat(8)}`.slice(0, 500),
    createdAt: new Date((NOW - 7200) * 1000).toISOString(),
    author: AUTHORS[2]!,
  },
];

const WORST_TRAY: StoryTrayItem[] = [...AUTHORS, ...AUTHORS].map((author, index) => ({
  author: index < AUTHORS.length ? author : { ...author, wallet: POSTS[index % POSTS.length]! },
  count: index === 2 ? 1 : 30,
  hasUnseen: index % 3 !== 1,
  hasLocked: index % 2 === 0,
}));

function story(index: number, overrides: Partial<StoryDto>): StoryDto {
  return {
    id: `fixture-${index}`,
    creator: AUTHORS[0]!.wallet,
    kind: "text",
    access: "public",
    minSupport: "0",
    post: null,
    createdAt: new Date((NOW - 60 * (index + 1)) * 1000).toISOString(),
    expiresAt: new Date((NOW + DAY) * 1000).toISOString(),
    unlocked: true,
    preview: null,
    mediaUrl: null,
    body: null,
    overlay: null,
    background: "purple",
    seen: false,
    ...overrides,
  };
}

const WORST_STORIES: StoryDto[] = [
  story(0, {
    // 280 characters, the limit, with one unbreakable stretch.
    body: `Wszystkiesprawozdaniafinansoweorazzałącznikisądostępnewjednymdokumencie ${"and the rest of a very long story text ".repeat(6)}`.slice(0, 280),
    background: "white",
  }),
  story(1, { body: "k", background: "green" }),
  story(5, {
    // 280 characters of Ukrainian in the largest type the player uses for short texts.
    body: `${UNBROKEN_UK} ${"і решта дуже довгої історії ".repeat(9)}`.slice(0, 280),
    background: "ink",
  }),
  story(2, { access: "supporters", minSupport: usd(1_000_000), unlocked: false, body: null }),
  story(3, { kind: "image", mediaUrl: "/api/media/private/missing.png", background: null }),
  story(4, { access: "followers", unlocked: false, body: null }),
];

type Fixture = { status?: number; body: unknown };

/** Answers an API path with fixture data, or `undefined` to let the request go to the server. */
export function resolveFixture(mode: FixtureMode, path: string): Fixture | undefined {
  const url = new URL(path, "http://fixture.local");
  const route = url.pathname;
  const posts = mode === "worst" ? WORST_POSTS : mode === "one" ? [WORST_POSTS[3]!] : [];
  const profile = mode === "worst" ? WORST_PROFILE : mode === "one" ? ONE_PROFILE : EMPTY_PROFILE;

  if (route === "/api/feed") return { body: { posts, nextCursor: null } };
  if (route === "/api/stories") {
    if (url.searchParams.get("creator")) {
      return { body: { stories: mode === "worst" ? WORST_STORIES : mode === "one" ? [WORST_STORIES[1]] : [] } };
    }
    return { body: { tray: mode === "worst" ? WORST_TRAY : mode === "one" ? [WORST_TRAY[2]] : [] } };
  }
  if (/^\/api\/stories\/[^/]+$/.test(route)) return { body: { ok: true } };
  if (route.startsWith("/api/profiles/")) return { body: { profile, following: mode === "one" } };

  const postRoute = /^\/api\/posts\/([^/]+)(\/[a-z]+)?$/.exec(route);
  if (postRoute) {
    const found = WORST_POSTS.find((entry) => entry.address === postRoute[1]) ?? posts[0];
    if (postRoute[2] === "/supporters") {
      return { body: { supporters: mode === "worst" ? WORST_SUPPORTERS : mode === "one" ? [WORST_SUPPORTERS[1]] : [] } };
    }
    if (postRoute[2] === "/comments") {
      return { body: { comments: mode === "worst" ? WORST_COMMENTS : mode === "one" ? [WORST_COMMENTS[3]] : [] } };
    }
    if (postRoute[2] === "/history") return { body: { account: postRoute[1], transactions: [] } };
    if (!postRoute[2]) {
      if (!found) return { status: 404, body: { error: "This post does not exist on-chain." } };
      return {
        body: { post: found, liked: mode === "one", contribution: { amount: usd(1_000_000_000), approved: false } },
      };
    }
  }
  if (/^\/api\/wallets\/[^/]+\/support$/.test(route)) {
    return {
      body: {
        supportTotal: mode === "empty" ? "0" : usd(1_234_567.89),
        contributions: posts.map((entry) => ({ post: entry, amount: usd(1_000_000_000), approved: false })),
      },
    };
  }
  if (route.startsWith("/api/proofs/")) {
    return {
      body: {
        proof:
          mode === "worst"
            ? {
                note: LONG_DESCRIPTION.slice(0, 1000),
                sha256: "ab".repeat(32),
                url: "/api/media/file/missing.jpg",
                contentType: "image/jpeg",
                createdAt: new Date((NOW - DAY) * 1000).toISOString(),
              }
            : null,
      },
    };
  }
  if (route.startsWith("/api/disputes/")) return { body: { notes: [] } };
  return undefined;
}
