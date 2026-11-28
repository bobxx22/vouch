import type { ReactNode } from "react";

/**
 * English: the source dictionary. Its shape is the type every other language must match
 * (`Dictionary`), so a missing or mistyped entry in a translation is a compile error.
 *
 * Entries are plain strings, or functions when a sentence carries a value. Functions keep
 * word order and plural forms inside the language file, where they belong. Amounts arrive
 * already formatted; entries that embed live elements (a countdown, a styled number) take
 * and return React nodes.
 */

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

export const en = {
  common: {
    connectWallet: "Connect wallet",
    signIn: "Sign in",
    settings: "Settings",
    share: "Share",
    cancel: "Cancel",
    copy: "Copy",
    copied: "Copied",
    amount: "Amount",
    balance: "Balance",
    explorer: "Explorer",
    support: "Support",
    skip: "Skip",
    backToFeed: "Back to the feed",
    createPost: "Create a post",
    networkDown: "The network did not answer. Reload the page to try again.",
    tryAgain: "Try again.",
    somethingWrong: "Something went wrong. Try again.",
    send: (amount: string | null) => (amount ? `Send ${amount}` : "Send"),
    yourMoney: "What happens to your money",
    theMoney: "What happens to the money",
    /** The token's name: "Test USDC" on a test network, plain "USDC" on mainnet. */
    usdc: (test: boolean): string => (test ? "Test USDC" : "USDC"),
    solForFees: "SOL for fees",
    confirmed: "Confirmed on Solana",
    lowBalance: (balance: string) => `You have ${balance}. Get more test USDC on the Faucet page.`,
    enterAmount: "Enter an amount.",
    minimum: (amount: string) => `The minimum is ${amount}.`,
    copyAddress: (value: string) => `Copy address ${value}`,
    copySignature: (value: string) => `Copy signature ${value}`,
    openInExplorer: "Open in Solana Explorer",
    ended: "Ended",
  },

  shell: {
    feed: "Feed",
    create: "Create",
    faucet: "Faucet",
    profile: "Profile",
    mainNav: "Main",
    skipToContent: "Skip to content",
    home: "Vouch home",
    collapse: "Collapse",
    expand: "Expand",
    collapseSidebar: "Collapse sidebar",
    expandSidebar: "Expand sidebar",
    dockAria: "Wallet and notifications",
  },

  wallet: {
    buttonAria: (address: string) => `Wallet ${address}. Open wallet panel.`,
    couldNotConnect: (name: string) => `Could not connect ${name}`,
    title: "Your wallet",
    connectedWith: (name: string, network: string | null) =>
      network ? `Connected with ${name} on ${network}.` : `Connected with ${name}.`,
    account: "Account",
    accountNumber: (index: number) => `Account ${index}`,
    switchHint: "Switch accounts to play both sides: publish with one, support with another.",
    yourProfile: "Your profile",
    claimHint: "Claim a username to start posting",
    getTestFunds: "Get test funds",
    faucetHint: "Free devnet USDC and SOL",
    settingsHint: "Profile, privacy, preferences and your data",
    disconnect: "Disconnect",
    connectTitle: "Connect a wallet",
    connectDescription: (network: string | null) =>
      network
        ? `Your wallet signs every payment. Vouch never holds your keys, and everything here runs on Solana ${network} with test money.`
        : "Your wallet signs every payment. Vouch never holds your keys.",
    looking: "Looking for wallets…",
    noneFound: "No Solana wallet found in this browser. Install one, then reload this page.",
    get: (name: string) => `Get ${name}`,
    demoHint: "No install needed. Three throw-away devnet accounts in this browser.",
  },

  feed: {
    everything: "Everything",
    asks: "Asks",
    promises: "Promises",
    auctions: "Auctions",
    newest: "Newest",
    endingSoon: "Ending soon",
    almostFunded: "Almost funded",
    sort: "Sort by",
    layout: "Feed layout",
    layoutList: "Cards: full posts, one after another",
    layoutCompact: "Compact: one line per post",
    layoutGrid: "Grid: many posts at a glance",
    tabs: "Feed",
    explore: "Explore",
    following: "Following",
    followTitle: "Follow people to fill this tab.",
    followBody:
      "Sign in with your wallet, follow a few creators, and their asks, promises and auctions show up here.",
    emptyTitle: "Nothing here yet.",
    emptyBody: "Be the first: ask for help, make a promise, or let people vote with a wheel.",
    caughtUpTitle: "You're all caught up.",
    posts: "Posts",
    kind: "Kind",
    closesIn: "Closes in",
    supporters: "Supporters",
    openPost: (title: string) => `Open the post: ${title}`,
    more: "more",
    likeAria: "Like",
    unlikeAria: "Remove your like",
    commentsAria: (count: number) =>
      count === 0 ? "Comments" : `${count} ${plural(count, "comment", "comments")}`,
    /** `shown` is the count as the language writes it ("4,321"). */
    viewComments: (count: number, shown: string) =>
      count === 1 ? "View 1 comment" : `View all ${shown} comments`,
    shareAria: "Share, or copy the Blink",
    loadMore: "Show more posts",
    loadFailed: "The next posts did not load.",
    loadErrorTitle: "The feed did not load.",
    retry: "Try again",
    search: "Search",
    openSearch: "Search posts and people",
    searchPlaceholder: "Search fundraisers and people",
    clearSearch: "Clear the search",
    closeSearch: "Close search",
    scopes: "Search results",
    scopePosts: "Posts",
    scopePeople: "People",
    noPostsTitle: (query: string) => `Nothing matches “${query}”.`,
    noPostsBody: "Titles and descriptions of open posts are searched. Try other words, or look among people.",
    noPeopleTitle: (query: string) => `Nobody matches “${query}”.`,
    noPeopleBody: "People are found by @username and by name.",
    followersShort: (count: number) => plural(count, "follower", "followers"),
    hero: {
      aria: "What Vouch is",
      claim: "Support people,",
      claimLight: "not promises.",
      lead: "Ask for help, put a bond behind a promise, or let your audience spin a wheel. Every dollar sits in on-chain escrow on Solana, and every spin is provably fair.",
      close: "Hide this introduction",
      kindsAria: "Show one kind of post",
      kinds: {
        ask: "Say what you need",
        promise: "Bonded until it is done",
        auction: "A provably fair wheel",
      },
    },
    bond: (amount: string) => `${amount} bond`,
    /** `shown` is the count as the language writes it ("1,284,001"). */
    backers: (count: number, shown: string) => `${shown} ${plural(count, "supporter", "supporters")}`,
  },

  post: {
    kinds: { ask: "Ask", promise: "Promise", auction: "Auction" },
    status: {
      active: "Open",
      delivering: "In progress",
      inReview: "In review",
      disputed: "Disputed",
      spinning: "Spinning",
      succeeded: "Funded",
      paid: "Paid out",
      failed: "Refunding",
      cancelled: "Cancelled",
      wheelSettled: "Wheel settled",
      awaitingSpin: "Awaiting spin",
      approved: "Approved",
      broken: "Broken",
      notFunded: "Not funded",
      funding: "Funding",
      deliveringPromise: "Delivering",
      goalMissed: "Goal missed",
    },
    inThePot: "in the pot",
    ofGoal: (goal: string) => `of ${goal}`,
    funded: "Funded",
    noOptions: "No options yet. Add the first one.",

    missingTitle: "This post does not exist.",
    loadErrorTitle: "The post could not be loaded.",
    missingBody: "The link may be wrong, or the post was created on another network.",

    fundingAria: "Funding",
    supporters: "Supporters",
    closesIn: "Closes in",
    closed: "Closed",
    backOption: "Back an option",
    fundPromise: "Fund this promise",
    takeBack: (amount: string) => `Take back ${amount}`,
    stillInEscrow: (mine: string, bondShare: string | null) =>
      `Your ${mine} is still in escrow${bondShare ? `, plus ${bondShare} from the creator's bond` : ""}. Only you can receive it.`,
    youPutIn: (amount: ReactNode): ReactNode => <>You put in {amount}.</>,
    paidOut: (amount: ReactNode, handle: string): ReactNode => (
      <>
        {amount} was paid out to {handle}.
      </>
    ),
    likesToggle: "likes. Toggle like.",
    likeFailed: "Could not save your like",
    postAccount: "Post account",
    escrowVault: "Escrow vault",

    claim: (amount: string) => `Claim ${amount}`,
    claimAndClose: (amount: string) => `Claim ${amount} and close`,
    closeAsk: "Close this ask",
    takeBackBond: (bond: string) => `Take back the ${bond} bond`,
    claiming: "Claiming…",
    claimed: "Claimed to your wallet",
    refunding: "Taking your money back…",
    refunded: (amount: string) => `${amount} returned to your wallet`,

    cancelAsk: "Cancel this ask",
    cancelAskWarning: "Supporters will be able to take all their money back. This cannot be undone.",
    cancelAuction: "Cancel this auction",
    cancelAuctionWarning: "Backers will be able to take all their money back. This cannot be undone.",
    cancelPromise: "Cancel this promise",
    cancelPromiseWarning:
      "The goal is not reached yet, so cancelling is free: supporters are refunded and your bond comes back.",
    giveUp: "Give up on this promise",
    giveUpWarning: (bond: string) =>
      `The promise is funded. Giving up refunds your supporters and hands them your ${bond} bond. This cannot be undone.`,
    cancelling: "Cancelling…",
    cancelled: "Post cancelled",
    refundsOpen: "Refunds are open",
    keepIt: "Keep it",
    inPotNow: (amount: string) => `${amount} is currently in the pot.`,
    raisedSoFar: (amount: string) => `${amount} has been raised so far.`,

    shareTitle: "Share this post",
    blinkVote: "vote with USDC",
    blinkBack: "back this post",

    everyoneRefunded: "Everyone has taken their money back.",
    noSupporters: "No supporters yet. Be the first.",
    supportersNote:
      "Read from the contribution accounts on-chain. Refunded contributions disappear from this list.",

    comments: "Comments",
    commentFailed: "Comment not posted",
    commentPlaceholder: "Say something",
    commentAria: "Your comment",
    commentSend: "Post",
    noComments: "No comments yet.",
  },

  contribute: {
    titles: { ask: "Back this ask", promise: "Fund this promise", auction: "Back an option" },
    closed: "This post is no longer open for contributions.",
    ownPost: "You can't back your own post.",
    newOptionMinimum: (amount: string) => `Adding an option takes at least ${amount}.`,
    nameOption: "Name your option.",
    nameTooLong: "Keep the name under 32 characters.",
    duplicate: "There is already an option with that name.",
    pickOption: "Pick an option.",
    sending: (amount: string) => `Sending ${amount}…`,
    sent: (amount: string, handle: string) => `${amount} sent to ${handle}`,
    heldInEscrow: "Held in escrow on Solana",
    feeNote:
      "Network fee under $0.01, paid in SOL. Your first contribution to a post also sets aside about 0.0023 SOL for its on-chain records.",
    option: "Option",
    yourOption: "Your option",
    newOptionAria: "Name of the new option",
    newOptionsStart: (amount: string) => `New options start at ${amount}.`,
    addOwn: "Add your own option",
  },

  profile: {
    openStories: (handle: string) => `Open ${handle}'s stories`,
    connectTitle: "Connect a wallet to see your profile.",
    connectBody:
      "Your profile shows what you raised, the promises you kept and the stories you share with supporters.",
    missingTitle: "Nobody has claimed this name.",
    loadErrorTitle: "The profile could not be loaded.",
    missingBody: "Check the spelling, or open a profile by its wallet address.",
    followFailed: "Could not follow",
    unfollowFailed: "Could not unfollow",
    addStory: "Add story",
    edit: "Edit profile",
    sendTip: "Send a tip",
    following: "Following",
    follow: "Follow",
    shareAria: "Share this profile",
    received: "received on-chain",
    followers: (count: number) => plural(count, "follower", "followers"),
    promisesKept: (broken: number) => (broken > 0 ? `promises kept, ${broken} broken` : "promises kept"),
    asksAndAuctions: "asks funded and auctions held",
    supported: (handle: string, amount: ReactNode): ReactNode => (
      <>
        You have supported {handle} with {amount} in total. That opens their supporter-only
        stories up to that amount.
      </>
    ),
    claimTitle: "Claim your username",
    claimBody:
      "Posts, tips and supporter-only stories all hang off your on-chain profile. Pick a name: it is reserved by the program, so nobody else can take it.",
    sections: "Profile sections",
    posts: "Posts",
    backing: "Backing",
    saved: "Saved",
    savedEmptyTitle: "Nothing saved yet.",
    savedEmptyBody: "Use the … menu of a post to save it for later. Only you see this list.",
    ownEmptyTitle: "You have not posted yet.",
    emptyTitle: "No posts yet.",
    ownEmptyBody: "Ask for help, put a bond behind a promise, or let people vote with a wheel.",
    emptyBody: (handle: string) => `${handle} has not asked for anything yet. You can still send a tip.`,
    shareTitle: (handle: string) => `Share ${handle}`,
    blinkTip: "tip",
    nothingInEscrow: "Nothing in escrow.",
    browseFeed: "Browse the feed",
    backingBody:
      "Posts you back show up here with what you put in. If one fails or is cancelled, this is where you take your money back.",
    refundingAmount: (amount: string) => `Refunding ${amount}…`,
    refundedAmount: (amount: string) => `${amount} is back in your wallet`,
    takeRefund: "Take refund",
    closedTitle: "This account is closed.",
    closedBody: (handle: string) =>
      `${handle} closed this account: what Vouch kept off-chain is deleted. The on-chain record below stays, and supporters can still open these posts to take refunds where they are open.`,
  },

  reputation: {
    aria: "Reputation",
    close: "Close",
    explainAria: (name: string) => `What is “${name}”?`,
    receivedLabel: "received",
    followersLabel: (count: number) => plural(count, "follower", "followers"),
    isNew: "New",
    noPromises: "no promises finished yet",
    keptOf: (kept: number, judged: number) =>
      `${kept} of ${judged} ${plural(judged, "promise", "promises")} kept`,
    completed: (count: number) => plural(count, "completed", "completed"),
    breakdown: (asks: number, promises: number, auctions: number) =>
      `${asks} ${plural(asks, "ask", "asks")} funded · ${promises} ${plural(promises, "promise", "promises")} kept · ${auctions} ${plural(auctions, "auction", "auctions")} held`,
    receivedCaption: (tips: string) => `Of this, ${tips} came as tips.`,
    whatItIs: "What it is",
    howCounted: "How it is counted",
    onChain: (handle: string) =>
      `Read from the chain: the Vouch program writes this number into ${handle}'s Profile account, and nobody else can change it.`,
    noProfile: (handle: string) =>
      `${handle} has no on-chain profile yet, so the program has nothing to count.`,
    offChain:
      "Stored off-chain, in the app's database: following is free and can be undone at any time, so it is not worth a transaction.",
    viewAccount: "Profile account on Solana Explorer",
    received: {
      title: "Received",
      what: (handle: string) =>
        `Everything paid out to ${handle} through Vouch: money released from escrow when their posts succeeded, plus tips.`,
      how: "The program adds to it on every payout from escrow and on every tip. Money still held in escrow is not counted until it is paid out.",
    },
    followers: {
      title: "Followers",
      what: (handle: string) =>
        `People who follow ${handle}: their posts fill the Following tab, and their followers-only stories open.`,
      how: "Each follow is one row in the app's database. Anyone can follow or unfollow at any time, for free.",
    },
    reliability: {
      title: "Reliability",
      what: (handle: string) =>
        `How many of ${handle}'s promises were kept. A promise is a post the creator backs with a bond of their own money.`,
      how: "Kept ÷ (kept + broken). A promise counts as kept when it pays out after supporters accept the proof, and as broken when its bond is slashed. Open promises do not count yet, so a profile with none finished shows New rather than 0%.",
    },
    trackRecord: {
      title: "Track record",
      what: (handle: string) => `Campaigns ${handle} carried through to a payout.`,
      how: "Asks that paid out, plus promises kept, plus wheel auctions held. The program counts each post once, at its first payout.",
    },
  },

  solanaPay: {
    button: "Pay with phone",
    titlePost: "Pay with your phone",
    titleProfile: (handle: string) => `Tip ${handle} from your phone`,
    description: (network: string | null) =>
      network
        ? `A Solana Pay QR. Scan it with Phantom or Solflare on your phone, switched to ${network}.`
        : "A Solana Pay QR. Scan it with Phantom or Solflare on your phone.",
    qrAria: (amount: string) => `Solana Pay QR code for ${amount}`,
    step1: "Open the wallet app and its QR scanner.",
    step2: (amount: string) => `Scan: the wallet asks Vouch for the transaction of ${amount}.`,
    step3: "Approve it. It counts towards your support of this creator, like a payment in the app.",
    copy: "Copy the Solana Pay link",
    note: "The QR holds a transaction request: the wallet fetches the transaction from this app, built by the same code as the button in the app and the Blink.",
  },

  tryCard: {
    title: "Try Vouch in 30 seconds",
    body: "Test money on Solana devnet. Each step checks itself off when its transaction is confirmed on-chain.",
    eyebrow: "Live on Solana devnet",
    claim: "Support people.",
    claimRest: "Verify everything.",
    lead: "Ask for help, promise work with a bond behind it, or let fans pick on a wheel. The money waits in a Solana escrow until the rules release it.",
    kinds: {
      ask: "Raise for a goal. All-or-nothing refunds itself.",
      promise: "A bond behind the deadline. Paid on proof.",
      auction: "A paid vote. A verifiable spin decides.",
    },
    kindsAria: "Three ways to raise",
    tour: "Try it in 30 seconds",
    allSteps: "All steps",
    hideSteps: "Hide steps",
    collapse: "Collapse",
    expand: "Expand",
    close: "Close",
    progress: (done: number, total: number) => `${done}/${total}`,
    wallet: "Connect the demo wallet",
    walletDone: "Wallet connected",
    useDemo: "Use the demo wallet",
    funds: "Get test money",
    getFunds: "Get 1,000 test USDC",
    fundsDone: (amount: string) => `${amount} test USDC in your wallet`,
    steps: {
      back: "Back a fundraiser",
      wheel: "Back an option on a wheel",
      tip: "Tip a creator",
      unlock: "Unlock a supporter-only story",
    },
    go: "Go",
    viewTx: "Transaction",
    next: "Next",
  },

  sidebar: {
    aria: "Around Vouch",
    linksAria: "About Vouch",
    profileTitle: "Complete your profile",
    progress: (done: number, total: number) => `${done} of ${total}`,
    dismiss: "Hide this checklist",
    items: {
      username: "Claim a username",
      avatar: "Add a picture",
      bio: "Write a short bio",
      links: "Add a link",
      story: "Post your first story",
    },
    liveTitle: "Live on-chain",
    backed: (who: string) => `${who} backed`,
    tipped: (who: string, to: string) => `${who} tipped ${to}`,
    aPost: "a post",
    endingTitle: "Ending soon",
    followTitle: "Who to follow",
    suggestionMeta: (received: string, record: number) =>
      `${received} received · ${record} completed`,
    links: {
      about: "About",
      faq: "FAQ",
      terms: "Terms",
      privacy: "Privacy",
      github: "GitHub",
      solana: "Built on Solana",
    },
  },

  postMenu: {
    open: "More actions",
    title: "Post",
    save: "Save",
    unsave: "Remove from saved",
    saved: "Saved. Find it on your profile.",
    unsaved: "Removed from saved",
    hide: "Hide this post",
    hidden: "Post hidden from your feed",
    mute: (handle: string) => `Not interested in ${handle}`,
    muted: (handle: string) => `You won't see posts by ${handle} in your feed`,
    undo: "Undo",
    copyLink: "Copy link",
    linkCopied: "Link copied",
    shareBlink: "Share or copy the Blink",
    report: "Report",
    failed: "That did not work",
    reportTitle: "Report this post",
    reportBody: (handle: string) =>
      `The moderator sees your report next to the post. ${handle} is not told who reported it.`,
    reasonLabel: "What is wrong with it?",
    reasons: {
      scam: "Scam or fraud",
      spam: "Spam",
      inappropriate: "Inappropriate content",
      impersonation: "Pretends to be someone else",
      other: "Something else",
    },
    noteLabel: "Anything the moderator should know (optional)",
    send: "Send report",
    reported: "Report sent. Thank you.",
  },

  moderation: {
    title: "Reports",
    description: "Posts people reported, newest first. Only the moderator wallet sees this page.",
    notModerator: "Only the moderator wallet (the admin of the program's config) can see reports.",
    none: "No reports.",
    by: (handle: string) => `reported by ${handle}`,
    against: (handle: string) => `post by ${handle}`,
    link: "Moderation: reports",
    linkHint: "You are the moderator. Reports people filed are listed here.",
  },

  claim: {
    claiming: (name: string) => `Claiming @${name}…`,
    claimed: (name: string) => `@${name} is yours`,
    rules: "3 to 20 characters: a-z, 0-9 and underscore.",
    rulesError: "Use 3 to 20 characters: a-z, 0-9 and underscore.",
    taken: "That name is taken. Try another one.",
    available: "Available.",
    checking: "Checking…",
    label: "Username",
    placeholder: "yourname",
    submit: "Claim username",
    note: "One transaction. It creates your on-chain profile and locks about 0.0023 SOL of rent for it.",
  },

  editProfile: {
    title: "Edit profile",
    pickPicture: "Pick a picture for the avatar.",
    uploadFailed: "The picture was not uploaded",
    notALink: (value: string) => `"${value}" is not a link.`,
    tooManyLinks: "Up to four links.",
    saved: "Profile saved",
    saveFailed: "The profile was not saved",
    save: "Save profile",
    changePicture: "Change picture",
    pictureHint: "JPEG, PNG or WebP. Shrunk before upload.",
    name: "Name",
    namePlaceholder: "Your name",
    bio: "Bio",
    bioPlaceholder: "What you do and what support goes towards.",
    links: "Links",
    linksHint: "One per line, up to four.",
  },

  shareSheet: {
    link: "Link",
    blink: "Blink",
    sendMoney: "send money",
    blinkBody: (action: string) =>
      `A Blink lets people ${action} right where the link is posted: on X, in a wallet, in a chat. They sign one transaction and never leave the page.`,
    localNote:
      "Blinks are fetched over the internet, so this one starts working once the app runs on a public address.",
    preview: "Preview the Blink",
  },

  tip: {
    title: (handle: string) => `Tip ${handle}`,
    noProfile: (handle: string) =>
      `${handle} has not claimed a username yet, so tips can't be counted for them.`,
    self: "You can't tip yourself.",
    paidStraight: "Paid straight to their wallet on Solana",
    feeNote:
      "Network fee under $0.01, paid in SOL. Your first tip to a creator also sets aside about 0.0012 SOL for the on-chain record of your support.",
    rule: (handle: string) =>
      `A tip is not held in escrow: it lands in ${handle}'s wallet in the same transaction and can't be taken back. The program adds it to your lifetime support of this creator, which is the number their supporter-only stories check.`,
  },

  promise: {
    aria: "Promise",
    title: "The promise",
    bond: "Bond:",
    bondToSupporters: "(goes to supporters)",
    bondReturned: "(returned to the creator)",
    bondLockedBy: (handle: string) => `locked by ${handle}`,
    currentStep: " (current step)",
    steps: {
      funding: "Funding",
      delivery: "Delivery",
      review: "Review",
      payout: "Payout",
      fundingActive: (raised: string, goal: string, countdown: ReactNode, funded: boolean): ReactNode => (
        <>
          {raised} of {goal}. Closes in {countdown}.
          {funded ? " The goal is reached, so the creator can already deliver." : ""}
        </>
      ),
      cancelled: "Cancelled by the creator before the goal was reached. Supporters take their money back.",
      notReached:
        "The goal was not reached. Supporters take their money back; the bond returns to the creator.",
      fundedWith: (amount: string) => `Funded with ${amount}.`,
      deliveryActive: (countdown: ReactNode): ReactNode => (
        <>The creator must submit a proof within {countdown}. Missing it breaks the promise.</>
      ),
      noTime: "no time",
      noProof: "No proof arrived in time. The promise is broken.",
      proofSubmitted: (date: string) => `Proof submitted ${date}.`,
      proofDue: (date: string) => `Proof is due by ${date}.`,
      reviewActive: (countdown: ReactNode): ReactNode => (
        <>Supporters check the proof. Silence approves it in {countdown}.</>
      ),
      disputed: "A supporter disputed the proof. The payout is frozen until the arbiter decides.",
      ruledBroken: "The arbiter ruled that the promise was not kept.",
      accepted: "The proof was accepted.",
      reviewAhead: (window: ReactNode): ReactNode => (
        <>
          Once the proof is in, supporters get {window} to approve or dispute it. Silence counts as
          approval.
        </>
      ),
      shortWindow: "That is a short window: check the proof as soon as it arrives.",
      paid: (amount: string) => `${amount} paid out and the bond returned.`,
      claimable: (raised: string, bond: string) =>
        `The creator can claim ${raised} plus the ${bond} bond.`,
      brokenPayout: (bond: string) => `Supporters take their money back and split the ${bond} bond.`,
      payoutAhead: "Released to the creator once the proof is accepted.",
    },
    approving: "Approving proof…",
    approvedToast: "Proof approved",
    recordingRuling: "Recording the ruling…",
    ruledForCreator: "Ruled for the creator",
    ruledForSupporters: "Ruled for the supporters",
    submitProof: "Submit proof",
    submitHint:
      "Upload what shows the work is done. Its SHA-256 goes on-chain, so the file cannot be swapped later. Submitting closes funding and starts the review.",
    proof: "Proof",
    proofImageAlt: "Proof submitted by the creator",
    openProofFile: "Open the proof file",
    hashLabel: "SHA-256 stored on-chain",
    approvedByAmount: "Approved by amount",
    reviewRule:
      "Everyone approves: paid at once. A majority approves: paid after half of the review window. Nobody objects: paid when the window ends. One dispute freezes the payout for the arbiter.",
    youApproved: "You approved this proof",
    approve: "Approve proof",
    dispute: "Dispute",
    disputeHeading: "Dispute",
    rulingTitle: "Your ruling as arbiter",
    rulingBody: (bond: string) =>
      `Compare the proof with what was promised. Ruling for the supporters refunds them and splits the creator's ${bond} bond between them. This cannot be undone.`,
    ruleKept: "Promise kept: pay the creator",
    ruleBroken: "Promise broken: refund supporters",
    checkFile: "Check the file against this hash",
    checkNote: "Check the note against this hash",
    matchesFile: "Matches: this is the file the creator committed to",
    matchesNote: "Matches: this is the text the creator committed to",
    mismatch: "Does not match the on-chain hash",
    downloadFailed: "The file could not be downloaded. Try again.",
    submitting: "Submitting proof…",
    submitted: "Proof submitted",
    reviewOpen: "The review window is open",
    notSubmitted: "Proof not submitted",
    proofSheetBody:
      "Show your supporters the promise is kept. The file's SHA-256 is written on-chain.",
    chooseFile: "Choose a file",
    chooseAnother: "Choose another file",
    note: "Note",
    notePlaceholder: "What did you deliver, and where can supporters see it?",
    openingDispute: "Opening dispute…",
    disputeOpened: "Dispute opened",
    payoutFrozen: "The payout is frozen until the arbiter decides",
    disputeFailed: "Dispute not opened",
    disputeTitle: "Dispute this proof",
    disputeBody:
      "Use this when the proof does not show what was promised. It freezes the payout, and the arbiter decides between you and the creator.",
    openDispute: "Open dispute",
    disputeLabel: "What is wrong with the proof?",
    disputeHint:
      "At least 10 characters. Your explanation is public; its hash is recorded with the dispute.",
  },

  auction: {
    aria: "Wheel auction",
    modes: {
      wheelElimination: {
        name: "Elimination wheel",
        open: "Every round one option is knocked out. A bigger slice means a bigger chance to go, and more money makes a slice smaller. The last option standing wins.",
        short:
          "Options are knocked out one by one. The more an option has, the less likely it goes. Last one standing wins.",
      },
      wheelInstant: {
        name: "Single spin",
        open: "One spin decides. Each option's slice is its share of the pot.",
        short: "One spin. Each option's chance to win equals its share of the pot.",
      },
      topWins: {
        name: "Top option wins",
        open: "No wheel here: when the creator closes the auction, the option with the most money wins.",
        short: "No wheel: the option with the most money wins.",
      },
    },
    replayingInstant: "The result is already on-chain. The wheel is replaying where it landed.",
    replayingRounds: "The result is already on-chain. The wheel is replaying it round by round.",
    stopped: "The wheel has stopped. The result below was derived on-chain from verifiable randomness.",
    closedTop: "The auction is closed. The option with the most money won.",
    frozen: "The auction is frozen. The VRF oracle is delivering randomness straight to the program.",
    under: "Under 0.1%",
    winner: "Winner",
    notBacked: "Not backed",
    stillOn: "Still on the wheel",
    outInRound: (round: number) => `Out in round ${round}`,
    didNotWin: "Did not win",
    notOnWheel: "Not on the wheel yet",
    riskRoundOne: (chance: string) => `${chance} risk in round 1`,
    chanceToWin: (chance: string) => `${chance} chance to win`,
    contributions: (count: number) => `${count} ${plural(count, "contribution", "contributions")}`,
    back: "Back",
    noOptions: "No options yet. Be the first to add one.",
    addOwnFrom: (amount: string) => `Add your own option from ${amount}`,
    anotherOption: "Another option",
    newOptionAria: "New option",
    add: "Add",
    spin: "Spin the wheel",
    spinNote:
      "One transaction. It freezes the auction and asks the VRF oracle for randomness (fee 0.0005 SOL). The oracle then settles the result on-chain; nobody, including you, can change or redo it.",
    settle: "Close and settle",
    settleOne: "Only one option has backing, so it wins without a spin.",
    settleTop: "The option with the most money wins. Ties go to the earlier option.",
    nothingBacked: "Backing is closed and nothing was backed. Cancel the auction to finish it.",
    needTwo: "The wheel needs at least two backed options before it can spin.",
    waiting: "Waiting for the oracle…",
    askAgain: "Ask again",
    askAgainNote: "The last request expired without an answer. A new one costs another 0.0005 SOL.",
    refundFrom: (date: string) =>
      `If no answer ever arrives, backers can take their money back from ${date}. Asking again does not move that date.`,
    requesting: "Requesting randomness…",
    spinning: "Wheel is spinning",
    oracleAnswers: "The VRF oracle answers in a few seconds",
    closing: "Closing the auction…",
    settled: "Auction settled",
    addingOption: "Adding option…",
    optionAdded: (label: string) => `"${label}" added`,
    fairTitle: "Provably fair: verified in your browser",
    verifiedTitle: "Verified in your browser",
    mismatchTitle: "The stored result does not match a local recomputation",
    fairBody: (instant: boolean) =>
      `This page took the amounts and the randomness stored in the auction account and ran the same math as the program. It got the same ${
        instant ? "landing point" : "knock-out order"
      } and the same winner. The animation above is a replay of that result, not a simulation.`,
    topBody: "The winner is simply the option with the largest amount in the auction account.",
    randomness: "Randomness (VRF output)",
    deliveredIn: "Delivered by the oracle in",
    history: "Auction account history",
    showDraws: "Show every draw",
    drawsBody: (n: ReactNode, formula: ReactNode): ReactNode => (
      <>
        Round {n} takes the first 16 bytes of {formula} as a little-endian number, modulo the total
        weight of the options still on the wheel.
      </>
    ),
    draw: (target: string, total: string) => `draw ${target} of ${total} →`,
  },

  wheel: {
    asking: "Asking the",
    oracle: "oracle",
    spinning: "Spinning",
    round: (round: number) => `Round ${round}`,
    ofRounds: (total: number) => `of ${total}`,
    winner: "Winner",
    onTheWheel: "on the wheel",
    stoppedOn: (label: string) => `The wheel stopped on ${label}.`,
    roundOut: (round: number, label: string) => `Round ${round}: ${label} is out.`,
    wins: (label: string) => `${label} wins.`,
    waiting: "Waiting for verifiable randomness.",
    skip: "Skip to result",
    replay: "Replay the spin",
    sound: "Wheel sound",
    mute: "Mute the wheel",
    unmute: "Unmute the wheel",
  },

  stories: {
    tray: "Stories",
    addStory: "Add story",
    you: "You",
    trayAria: (handle: string, unseen: boolean, locked: boolean) =>
      `Stories of ${handle}${unseen ? ", new" : ""}${locked ? ", has supporter-only stories" : ""}`,
    dialogAria: (handle: string) => `Stories of ${handle}`,
    previous: "Previous story",
    next: "Next story",
    soundOn: "Turn sound on",
    soundOff: "Turn sound off",
    deleteStory: "Delete this story",
    close: "Close stories",
    followFailed: "Could not follow",
    deleted: "Story deleted",
    deleteFailed: "The story was not deleted",
    access: {
      public: "Everyone",
      followers: "Followers",
      supporters: (amount: string) => `Supporters ${amount}+`,
      postDonors: "Backers of a post",
    },
    supportersOnly: "Supporters only",
    supportersBody: (handle: string) =>
      `of lifetime support for ${handle} opens this story. The total is counted on-chain from your tips and contributions.`,
    progressAria: "Your support towards this story",
    youAreAt: (amount: ReactNode): ReactNode => <>You are at {amount}</>,
    tipToUnlock: (amount: string) => `Tip ${amount} to unlock`,
    signInToCheck: "Sign in to check your access",
    followersOnly: "Followers only",
    followersBody: (handle: string) => `Follow ${handle} to open this story. Following is free.`,
    followHandle: (handle: string) => `Follow ${handle}`,
    backersOnly: "Backers only",
    backersBody: (handle: string) => `This story is for people who backed one of ${handle}'s posts.`,
    openPost: "Open the post",
    supportSticker: (title: string) => `Support: ${title}`,
    tipReason: (amount: string) => `${amount} of lifetime support opens this story.`,
  },

  composer: {
    access: {
      public: { label: "Everyone", hint: "Anyone who opens your profile or the feed." },
      followers: { label: "Followers", hint: "People who follow you." },
      supporters: {
        label: "Supporters",
        hint: "People whose lifetime support of you, counted on-chain, reaches the amount you set.",
      },
      post_donors: { label: "Backers of a post", hint: "People who backed one of your posts." },
    },
    badFile: "This file can't be used",
    claimFirst: "Claim a username first: support is counted against your on-chain profile.",
    setAmount: "Set the amount that unlocks this story.",
    pickPost: "Pick the post whose backers may see this.",
    live: "Story is live",
    disappears: "It disappears in 24 hours.",
    failed: "The story was not posted",
    openProfile: "Open your profile",
    who: "Who can open it",
    unlocksAt: "Unlocks at",
    ofSupport: "of support",
    blurredNote: (tipLabel: ReactNode): ReactNode => (
      <>Everyone else sees a blurred preview and {tipLabel}.</>
    ),
    tipQuote: (amount: string) => `“Tip ${amount} to unlock”`,
    noPosts: "You have no posts yet.",
    post: "Post",
    choosePost: "Choose a post",
  },

  editor: {
    title: "Story editor",
    close: "Close the editor",
    startTitle: "New story",
    startBody: "A photo or a video, or a few words on the gradient. It stays up for 24 hours.",
    gallery: "Photo or video",
    camera: "Camera",
    text: "Words only",
    textHint: "On the Solana gradient",
    formats: "JPEG, PNG, WebP, GIF, MP4 or WebM",
    addText: "Add text",
    stickers: "Stickers",
    undo: "Undo",
    remove: "Remove this layer",
    done: "Done",
    add: "Add",
    preview: "Preview",
    backToEdit: "Edit",
    share: "Share",
    sharing: "Sharing…",
    previewHint: "This is how viewers will see it. Stickers work once it is shared.",
    trash: "Drop it on the trash to delete it",
    tooMany: "A story holds up to 24 layers.",
    backgroundAria: (name: string) => `Background: ${name}. Change it`,
    gradients: { solana: "Solana", dusk: "Dusk", night: "Night", lagoon: "Lagoon" },
    layerAria: (kind: string) => `${kind}. Drag to move, pinch to resize and turn.`,
    layerKinds: {
      text: "Text",
      emoji: "Emoji",
      clock: "Time",
      donate: "Support sticker",
      mention: "Mention",
      link: "Link",
      supporters: "Supporters badge",
    },
    textPlaceholder: "Type something",
    textAria: "Text of the story",
    fontStyle: "Type style",
    fonts: { sans: "Sans", light: "Light", heavy: "Heavy", mono: "Mono" },
    alignAria: (current: string) => `Alignment: ${current}. Change it`,
    aligns: { center: "centred", left: "left", right: "right" },
    backingAria: (current: string) => `Text backing: ${current}. Change it`,
    backings: { none: "none", soft: "translucent", solid: "solid" },
    color: "Text colour",
    colors: {
      "#ffffff": "White",
      "#000000": "Black",
      "#9945ff": "Purple",
      "#14f195": "Green",
      "#dc1fff": "Magenta",
      "#c4a1ff": "Lavender",
      "#6693f7": "Blue",
      "#ffc24b": "Gold",
      "#ff5c7a": "Coral",
    },
    discardTitle: "Discard this story?",
    discardBody: "What you made here is not saved anywhere.",
    keepEditing: "Keep editing",
    discard: "Discard",
    mentionInvalid: "A username has 3 to 20 characters: a-z, 0-9 and underscore.",
    mentionMissing: "Nobody has this username.",
    linkInvalid: "Enter a web address, such as example.com.",
    sticker: {
      donate: "Support",
      donateHint: "Viewers back one of your posts",
      mention: "Mention",
      mentionHint: "Opens their profile",
      link: "Link",
      linkHint: "Opens a web page",
      supporters: "Supporters only",
      supportersHint: "Marks a gated story",
      time: "Time",
      date: "Date",
      decorHint: "When you made it",
      emoji: "Emoji",
      donatePick: "Which post should the sticker support?",
      noOpenPosts: "You have no open posts.",
      mentionLabel: "Username",
      linkLabel: "Web address",
    },
  },

  streamer: {
    you: "You",
    alias: {
      creator: (number: number) => `Creator #${number}`,
      supporter: (number: number) => `Supporter #${number}`,
      member: (number: number) => `Member #${number}`,
    },
    indicator: "Streamer mode",
    indicatorAria: "Streamer mode is on. Open settings to turn it off.",
    on: "Streamer mode is on",
    off: "Streamer mode is off",
    hint: "Use full screen (F11) to hide the address bar; your browser may still suggest pages you visited earlier — consider a separate browser profile for streaming.",
    setting: "Streamer mode",
    settingHint:
      "Hides names, usernames, avatars, wallet addresses, balances and amounts on this screen, and gives links random addresses. Nothing changes on the server. Shift+S switches it.",
    section: "Streaming",
    hidden: "Hidden in streamer mode",
    mediaHidden: "Picture hidden in streamer mode",
    shareHidden:
      "Links are hidden in streamer mode: they would show viewers which page this is. Turn the mode off to share.",
    editHidden: "Turn streamer mode off to edit your profile: the form shows your name and links.",
    expiredTitle: "This link has expired.",
    expiredBody: "Links opened in streamer mode work for a day, in the browser that opened them.",
  },

  create: {
    kinds: {
      ask: {
        title: "Ask",
        line: "Say what you need. Supporters chip in; you choose whether it is all-or-nothing.",
        heading: "New ask",
        publish: "Publish ask",
        placeholder: "Vet bill for my dog's surgery",
      },
      promise: {
        title: "Promise",
        line: "Commit to doing something once funded. You lock a bond; the money is released when supporters accept your proof.",
        heading: "New promise",
        publish: "Publish promise",
        placeholder: "I'll run a marathon if we raise $500",
      },
      auction: {
        title: "Wheel auction",
        line: "Let people pay to push their option. A verifiably random wheel decides; everything raised is yours.",
        heading: "New wheel auction",
        publish: "Publish wheel auction",
        placeholder: "Which game do I finish next?",
      },
    },
    connectTitle: "Publish a post.",
    connectBody: "Connect a wallet to ask for support, make a promise or start a wheel auction.",
    nameTitle: "First, pick a name.",
    nameBody:
      "Posts belong to a profile. Your username is reserved on-chain and becomes your link: /u/yourname.",
    chooseTitle: "What are you posting?",
    problems: {
      title: "Add a title.",
      titleLong: "Keep the title under 80 characters.",
      goal: "Set a goal of at least $0.01.",
      bond: (bond: string, balance: string) =>
        `The bond is ${bond} but you have ${balance}. Lower the goal or get test USDC on the Faucet page.`,
      duplicateOptions: "Two options have the same name.",
      optionLong: "Keep option names under 32 characters.",
      twoOptions: "Add at least two options, or let viewers add their own.",
      minimum: "Set a minimum contribution of at least $0.01.",
      newOptionPrice: "The price of a new option cannot be below the minimum contribution.",
    },
    uploadFailed: "The file was not uploaded",
    tryAnotherFile: "Try another file.",
    publishing: "Publishing…",
    published: "Published",
    publishedPromise: "Promise published, bond locked",
    addingOptions: "Adding the remaining options…",
    optionsAdded: "All options added",
    notPublished: "Not published",
    changeType: "Change type",
    question: "Question",
    titleLabel: "Title",
    titleHint: (bytes: number) => `${bytes}/80. This line is stored on-chain.`,
    details: "Details",
    detailsHint: "Optional. Tell people why, and what they can expect.",
    media: "Picture or video",
    mediaHint: "Optional. Up to 8 MB for pictures, 40 MB for video.",
    mediaAlt: "Selected media",
    removeMedia: "Remove media",
    addMedia: "Add media",
    goal: "Goal",
    ifNotReached: "If the goal is not reached",
    allOrNothing: "All or nothing",
    allOrNothingLine: "Money stays in escrow. Miss the goal and every supporter takes theirs back.",
    keep: "Keep what you raise",
    keepLine: "You can claim whatever comes in, at any time. No refunds.",
    bond: "Your bond",
    bondNote: (amount: ReactNode): ReactNode => (
      <>
        {amount} of your own USDC is locked with the post. Keep the promise and it comes back.
        Break it and it is split between your supporters.
      </>
    ),
    delivery: "Time to deliver after funding closes",
    review: "Review window for supporters",
    reviewHint: "Supporters approve or dispute your proof in this window. Silence counts as approval.",
    howItEnds: "How it ends",
    options: "Options",
    optionNumber: (index: number) => `Option ${index}`,
    removeOption: (index: number) => `Remove option ${index}`,
    addOption: "Add option",
    viewerOptions: "Let viewers add options",
    viewerOptionsHint: "Anyone can bring their own option by backing it.",
    minContribution: "Minimum contribution",
    newOptionPrice: "Price of a new option",
    backingCloses: "Backing closes in",
    fundingCloses: "Funding closes in",
    deadlineHint: "Short windows are handy for trying the whole flow.",
    rentNote: (sol: string, bond: string | null) =>
      `One transaction. Publishing sets aside about ${sol} SOL of rent for the post and its escrow account${
        bond ? `, and moves your ${bond} bond into that escrow` : ""
      }.`,
  },

  faucet: {
    sending: "Sending test funds…",
    usdcSent: (amount: string) => `${amount} test USDC sent`,
    solSent: (amount: string) => `${amount} SOL sent for fees`,
    moreIn: (minutes: number) => `More test USDC in ${minutes} min`,
    plusSol: (amount: string) => `Plus ${amount} SOL for fees`,
    noAnswer: "The faucet did not answer. Try again.",
    nothingSent: "No funds sent",
    claiming: "Claiming test USDC…",
    claimed: "Test USDC claimed",
    headline: "Test money,",
    headlineAccent: "on the house.",
    intro:
      "Vouch runs on Solana devnet. Take 1,000 test USDC and a little SOL for fees, then back a post, make a promise or spin a wheel. None of it is real money.",
    getFunds: "Get test funds",
    claimWithWallet: "Or claim with my wallet",
    connectHint: "Connect a wallet and the faucet sends funds straight to it. You sign nothing.",
    looking: "Looking for your wallet…",
    perClaim: "1,000 USDC per claim",
    perClaimBody: "Minted by the program itself. One claim per wallet every 10 minutes.",
    solTitle: "SOL when you have none",
    solBody:
      "Wallets that run low get 0.02 SOL for fees and account rent. Come back any time you run out.",
    token: "The token",
    tokenBody: "A devnet test mint with 6 decimals.",
  },

  settings: {
    title: "Settings",
    description:
      "Appearance and sound are saved in this browser. Your wallet and your data are below.",
    appearance: "Appearance",
    language: "Language",
    languageHint: "The app's own text. Posts and comments stay as people wrote them.",
    languageFailed: "The language could not be loaded",
    motion: "Reduce motion",
    motionHint:
      "Cards, sheets and the wheel change state at once instead of moving. System follows your device.",
    system: "System",
    on: "On",
    off: "Off",
    theme: "Theme",
    themeHint: "Dimmed lifts the dark surfaces a step. Colours and shapes stay the same.",
    dark: "Dark",
    dimmed: "Dimmed",
    feed: "Feed layout",
    feedHint:
      "Cards show full posts one after another. Compact shows one line per post. Grid shows many at a glance.",
    list: "Cards",
    compact: "Compact",
    grid: "Grid",
    sound: "Sound",
    wheelSound: "Wheel sound",
    wheelSoundHint: "Ticks while the auction wheel spins, and a chord for the winner.",
    wallet: "Wallet and session",
    noWallet:
      "No wallet is connected. Browsing works without one; paying, posting and signing in need a wallet.",
    connectedWith: (name: string | undefined) => `Connected with ${name ?? "a wallet"}`,
    viewOnExplorer: "View on Solana Explorer",
    session: "Session",
    signedIn:
      "Signed in on this device. The session ends by itself after 7 days, or now if you sign out. Your wallet stays connected.",
    signedOut:
      "Not signed in. Signing in is free and sends no transaction; it lets you comment, follow and open stories.",
    signOut: "Sign out",
    walletRow: "Wallet",
    walletHint: "Disconnecting also ends the session. Nothing on-chain changes.",
    data: "Privacy and data",
    dataIntro: "Vouch holds two kinds of data about you.",
    onChainTitle: "On-chain: permanent",
    onChainBody:
      "Your username, posts, contributions, tips and reputation are Solana accounts. Nobody can edit or delete them, including us. Escrow and reputation only work because that history cannot be rewritten.",
    offChainTitle: "Off-chain: yours to take or delete",
    offChainBody:
      "Display name, bio, avatar and links, comments, likes, who you follow, stories with their media, and which stories you watched.",
    connectForData: "Connect the wallet whose data you want to download or delete.",
    download: "Download my data",
    delete: "Delete my data",
    dataNote:
      "The download is one JSON file with every row stored under your wallet. Both actions ask your wallet for a free signature if you are not signed in.",
    downloading: "Your data file is downloading",
    downloadingBody: "It is a JSON file. Links to private files inside it expire after an hour.",
    downloadFailed: "The data file was not prepared",
    deleted: "Your off-chain data is deleted",
    deleteFailed: "Nothing was deleted",
    confirmTitle: "Delete your off-chain data?",
    deletedForGood: "Deleted for good:",
    deletedList:
      "your display name, bio, avatar and links, your comments and likes, the list of people you follow, your stories with their media, and your story views.",
    stays: "Stays:",
    staysList:
      "everything on-chain. The descriptions and pictures of your posts, your proofs and your dispute notes stay too: each is the readable half of a hash you put on-chain, and other people's money may depend on it. The faucet keeps its log of grants.",
    typeToConfirm: (phrase: ReactNode): ReactNode => <>Type {phrase} to confirm</>,
    deleteForGood: "Delete for good",
    removed: (parts: {
      profile: boolean;
      comments: number;
      likes: number;
      following: number;
      stories: number;
      storyViews: number;
      files: number;
      blocks: number;
    }) => {
      const count = (value: number, one: string, many: string) =>
        value === 0 ? null : `${value} ${plural(value, one, many)}`;
      const list = [
        parts.profile ? "profile details" : null,
        count(parts.comments, "comment", "comments"),
        count(parts.likes, "like", "likes"),
        count(parts.following, "follow", "follows"),
        count(parts.stories, "story", "stories"),
        count(parts.storyViews, "story view", "story views"),
        count(parts.files, "file", "files"),
        count(parts.blocks, "block", "blocks"),
      ].filter((part): part is string => part !== null);
      return list.length > 0 ? `Removed: ${list.join(", ")}.` : "There was nothing stored to remove.";
    },
  },

  settingsNav: {
    title: "Settings",
    back: "Settings",
    sectionsAria: "Settings sections",
    search: "Search settings",
    clearSearch: "Clear the search",
    noResults: (query: string) => `No setting matches “${query}”.`,
    resultsAria: "Matching settings",
    sections: {
      account: {
        title: "Account",
        hint: "Profile, wallet and session",
        description: "How you appear to others, and the wallet this browser is connected with.",
      },
      notifications: {
        title: "Notifications",
        hint: "Inbox, and what to tell you about",
        description:
          "Money that reached you, comments, followers, promises and wheels you are part of, new stories.",
      },
      privacy: {
        title: "Privacy and safety",
        hint: "Streamer mode, blocked accounts",
        description: "What this screen shows while you stream, and whom you keep away.",
      },
      preferences: {
        title: "Preferences",
        hint: "Language, theme, motion, feed, sound",
        description: "How the app looks and sounds. Saved in this browser, never sent anywhere.",
      },
      activity: {
        title: "Your activity",
        hint: "Payments, comments, likes, follows, stories",
        description:
          "What you did on Vouch. Payments are read from the chain; everything else can be removed here.",
      },
      data: {
        title: "Your data",
        hint: "Download it, delete it, close the account",
        description: "What Vouch keeps about you, where, and how to take it or delete it.",
      },
      help: {
        title: "Help and about",
        hint: "FAQ, what's new, support, terms",
        description: "Short answers, the changelog, where to report a problem, and the fine print.",
      },
    },
    profile: "Profile",
    profileHint: "Name, bio, picture and links. Your @username is on-chain and cannot be renamed.",
    claimHint: "Claim a username first: your profile hangs off it.",
    wallet: "Wallet and session",
    language: "Language",
    theme: "Theme",
    motion: "Reduce motion",
    feed: "Feed layout",
    sound: "Wheel sound",
    streamer: "Streamer mode",
    blocked: "Blocked accounts",
    session: "Session",
    disconnect: "Disconnect wallet",
    download: "Download my data",
    delete: "Delete my data",
    close: "Close my account",
    faq: "Questions",
    whatsNew: "What's new",
    support: "Support",
    terms: "Terms of use",
    privacyPolicy: "Privacy policy",
    about: "About",
    payments: "Payments",
    comments: "Comments",
    likes: "Likes",
    following: "Following",
    stories: "Stories",
  },

  activity: {
    signInTitle: "Sign in to see your activity",
    signInBody:
      "Your comments, likes, follows and stories belong to your wallet. Signing in is free and sends no transaction.",
    payments: "Payments",
    paymentsHint:
      "Read from your latest 50 transactions on Solana. They are on-chain and permanent; each one opens on Explorer.",
    noPayments: "No contributions, tips, refunds or claims in your latest transactions.",
    loadFailed: "This did not load. Try again in a moment.",
    retry: "Try again",
    kinds: { contribution: "Contribution", tip: "Tip", refund: "Refund", claim: "Payout" },
    tipTo: (handle: string) => `To ${handle}`,
    fromPost: "Post",
    unknownPost: "A post that is no longer listed",
    comments: "Comments",
    noComments: "You have not commented yet.",
    likes: "Likes",
    noLikes: "You have not liked anything yet.",
    following: "Following",
    noFollowing: "You do not follow anyone yet.",
    stories: "Stories",
    noStories: "You have no stories.",
    storyLive: (left: string) => `Live, ${left} left`,
    storyExpired: "Expired",
    storyKinds: { image: "Photo story", video: "Video story", text: "Words story" },
    remove: "Delete",
    unlike: "Unlike",
    unfollow: "Unfollow",
    removeAria: (what: string) => `Delete: ${what}`,
    unlikeAria: (what: string) => `Unlike: ${what}`,
    unfollowAria: (who: string) => `Unfollow ${who}`,
    removed: "Removed",
    removeFailed: "Not removed",
    showAll: (count: number) => `Show all ${count}`,
    showFewer: "Show fewer",
    viewTx: "Open the transaction on Solana Explorer",
    offChainNote:
      "Comments, likes, follows and stories are off-chain: removing one here deletes it for good.",
  },

  help: {
    faq: "Questions",
    faqItems: [
      {
        id: "escrow",
        q: "What is escrow here?",
        a: "Every post has its own vault: a token account owned by the post's program address. Money you give goes into it, not to the creator. Only the Vouch program can move it out, and only by the post's rules: to the creator when the post succeeds, or back to you when it fails or is cancelled. Nobody, including us, can take it any other way.",
      },
      {
        id: "bond",
        q: "What is a bond?",
        a: "A creator who makes a promise locks some of their own money (at least 10% of the goal) in the same vault. If supporters accept the proof, the bond comes back with the payout. If the promise is broken, supporters get their money back plus a share of the bond.",
      },
      {
        id: "vrf",
        q: "How is the wheel fair?",
        a: "The randomness comes from a verifiable random function (MagicBlock VRF). An oracle produces it with a proof, the VRF program checks the proof on-chain and delivers 32 random bytes to Vouch, which computes the result itself. The page replays the same math in your browser and shows “verified” only if it gets the same winner. Backers never win money: an auction is a paid vote.",
      },
      {
        id: "faucet",
        q: "Where does the money come from?",
        a: "From the Faucet page. It gives 1,000 test USDC (a devnet token with six decimals, minted by the program) and a little SOL for fees. None of it is worth anything.",
      },
      {
        id: "devnet",
        q: "What is devnet?",
        a: "Solana's public test network. It works like the real one, transactions and Explorer included, but its tokens are free. Vouch runs only there; a mainnet launch would need an audit first.",
      },
      {
        id: "signin",
        q: "Why sign a message to sign in?",
        a: "Signing proves the wallet is yours without a password. The message says it sends no transaction and costs nothing; the server checks the signature and gives this browser a session.",
      },
    ],
    whatsNew: "What's new",
    changes: [
      {
        date: "28 Nov",
        items: [
          "Settings became a page with sections, search, Your activity, closing the account, and this help.",
          "Profiles show reliability and track record, each explaining how it is counted.",
          "Search, streamer mode, a full-screen story editor and a feed of full cards.",
        ],
      },
      {
        date: "27 Nov",
        items: [
          "A redesign after solana.com: black stage, hairline grids, one white action per screen.",
          "Russian, a Dimmed theme, wheel sound, the grid feed, download and delete your data.",
        ],
      },
      {
        date: "26 Nov",
        items: [
          "The program on devnet: asks, bonded promises, wheel auctions with VRF, tips, supporter-only stories, Blinks.",
        ],
      },
    ],
    support: "Support",
    supportBody:
      "Something broken or unclear? Open an issue on GitHub: what you did, what you expected, and the transaction signature if there is one.",
    openIssue: "Open an issue on GitHub",
    legal: "Terms and privacy",
    terms: "Terms of use",
    termsItems: [
      "Vouch is a hackathon demo on Solana devnet. Its tokens are test tokens with no value; do not send real funds to any address you see here.",
      "You are responsible for what you post. Posts, proofs and comments must not break the law or other people's rights; content that does may be removed from the app (what is on-chain stays on-chain).",
      "Promises are judged by their supporters and, in a dispute, by one arbiter wallet. The program decides who gets the money; we cannot reverse a transaction.",
      "The software is provided as is, without warranty, under the MIT license.",
    ],
    privacy: "Privacy policy",
    privacyItems: [
      "On-chain: your wallet address, username, posts, contributions, tips and reputation are public on Solana, like any transaction.",
      "Off-chain, in the app's database: your display name, bio, avatar and links, comments, likes, follows, stories, story views, and uploaded files. You can download or delete them in Your data.",
      "We keep no email, password or phone number. Sign-in is a signature; the session is one HTTP-only cookie. The faucet stores a keyed hash of your network address to limit abuse, never the address itself.",
      "Preferences such as language, theme and streamer mode stay in your browser.",
    ],
    about: "About",
    aboutBody:
      "Vouch: asks, bonded promises, wheel auctions and supporter-only stories, with every dollar in escrow on Solana. Built for the Dev3pack Global Hackathon.",
    program: "Program",
    mint: "Test USDC mint",
    sourceCode: "Source code",
    license: "Open source under the MIT license.",
  },

  notifications: {
    bell: (count: number) =>
      count === 0 ? "Notifications" : `Notifications, ${count} unread`,
    inbox: "Inbox",
    unread: "Unread",
    unreadCount: (count: number) =>
      count === 0 ? "All caught up" : `${count} unread`,
    markAllRead: "Mark all as read",
    empty:
      "Nothing yet. When someone backs your post, tips you, comments or follows you, when a promise or a wheel you are part of moves, or when someone you follow posts a story, it shows up here.",
    loadMore: "Show older",
    signIn: "Notifications belong to your wallet. Sign in to see them; it is free and sends no transaction.",
    switches: "What to tell you about",
    switchesHint: "A kind you switch off is neither collected nor shown.",
    saveFailed: "Not saved",
    kinds: {
      contribution: {
        label: "Contributions to your posts",
        hint: "Someone backed your ask, your promise or an option of your wheel.",
      },
      tip: { label: "Tips", hint: "Someone tipped you." },
      comment: { label: "Comments on your posts", hint: "With the first words of the comment." },
      follower: { label: "New followers", hint: "Once per person." },
      promise: {
        label: "Promises",
        hint: "Proofs to check on promises you backed; approvals, disputes and rulings on yours.",
      },
      wheel: { label: "Wheel auctions", hint: "Spins and results of wheels you created or backed." },
      story: { label: "Stories", hint: "New stories from people you follow." },
    },
    text: {
      someone: "Someone",
      aPost: "a post",
      contribution: (actor: string, amount: string, title: string) =>
        `${actor} backed “${title}” with ${amount}`,
      tip: (actor: string, amount: string) => `${actor} tipped you ${amount}`,
      comment: (actor: string, title: string) => `${actor} commented on “${title}”`,
      follower: (actor: string) => `${actor} started following you`,
      proofSubmitted: (actor: string, title: string) =>
        `${actor} submitted a proof for “${title}”. Check it before the review window ends.`,
      proofApproved: (actor: string, title: string) => `${actor} approved your proof for “${title}”`,
      promiseDisputed: (actor: string, title: string) => `${actor} disputed your proof for “${title}”`,
      ruledKept: (title: string) => `The arbiter ruled that “${title}” was kept`,
      ruledBroken: (title: string) =>
        `The arbiter ruled that “${title}” was broken: supporters can take their money back`,
      spinning: (title: string) => `The wheel is spinning on “${title}”`,
      settled: (title: string, winner: string | null) =>
        winner ? `The wheel stopped on “${title}”: ${winner} won` : `The wheel stopped on “${title}”`,
      story: (actor: string, gated: boolean) =>
        gated ? `${actor} posted a locked story` : `${actor} posted a story`,
    },
  },

  blocking: {
    more: (handle: string) => `More about ${handle}: block`,
    block: (handle: string) => `Block ${handle}`,
    unblock: (handle: string) => `Unblock ${handle}`,
    unblockShort: "Unblock",
    blockHint:
      "Blocking stops them from following you or commenting on your posts, and hides their posts, comments and stories from you. They are not told.",
    confirmTitle: (handle: string) => `Block ${handle}?`,
    confirmBody:
      "They can't follow you or comment on your posts. Their posts, comments and stories disappear from your feed, and follows between you end. Tips and contributions are on-chain and can't be refused. You can unblock at any time.",
    confirm: "Block",
    blocked: (handle: string) => `${handle} is blocked`,
    unblocked: (handle: string) => `${handle} is unblocked`,
    failed: "That did not work",
    notice: (handle: string) =>
      `You blocked ${handle}. Their posts and stories are hidden from your feed, and they can't follow you or comment on your posts.`,
    listTitle: "Blocked accounts",
    listEmpty:
      "You have not blocked anyone. To block someone, open their profile and press the ⋯ button.",
    since: (when: string) => `Blocked ${when}`,
    signIn: "Sign in to see the accounts you blocked.",
  },

  closeAccount: {
    title: "Close your account",
    body: "Closing deletes everything Vouch keeps about you off-chain (the same as Delete my data), takes your profile and posts out of the feed, the search and the story row, and keeps this wallet from commenting, following, liking or posting stories until you reopen the account.",
    stays:
      "Your @username, posts, contributions, tips and reputation are on-chain and stay there for good: the program has no instruction that erases them, so nobody can, including us. Post pages stay reachable by their links, because supporters may still need them to take refunds.",
    button: "Close my account",
    confirmTitle: "Close your account?",
    confirm: "Close for good",
    closed: "Your account is closed",
    failed: "The account was not closed",
    closedState:
      "This account is closed: its off-chain data is deleted and it is hidden from the feed and search. The on-chain records stay.",
    reopen: "Reopen my account",
    reopenNote: "Reopening shows your profile again. What was deleted stays deleted.",
    reopened: "Your account is open again",
    reopenFailed: "The account was not reopened",
  },

  time: {
    daysHours: (days: number, hours: number) => `${days}d ${hours}h`,
    hoursMinutes: (hours: number, minutes: number) => `${hours}h ${minutes}m`,
    minutesSeconds: (minutes: number, seconds: number) => `${minutes}m ${seconds}s`,
    seconds: (seconds: number) => `${seconds}s`,
    justNow: "just now",
    minutesAgo: (count: number) => `${count}m ago`,
    hoursAgo: (count: number) => `${count}h ago`,
    daysAgo: (count: number) => `${count}d ago`,
    /** A duration in words: "2 minutes", "1 hour", "3 days". */
    span: (count: number, unit: "second" | "minute" | "hour" | "day") =>
      `${count} ${unit}${count === 1 ? "" : "s"}`,
    /** The same, short enough for a chip: "3 min", "1 hour", "7 days". */
    chip: (count: number, unit: "minute" | "hour" | "day") =>
      unit === "minute" ? `${count} min` : `${count} ${unit}${count === 1 ? "" : "s"}`,
  },

  rules: {
    askAllOrNothing: (goal: string) =>
      `Your USDC is locked in escrow. If the goal of ${goal} is not reached by the deadline, you take all of it back yourself.`,
    askKeep: (creator: string) =>
      `Your USDC goes into the post's escrow and ${creator} can claim it at any time. This kind of ask does not refund.`,
    promise: (creator: string, window: string, bond: string) =>
      `Your USDC stays in escrow until ${creator} proves the work and supporters accept it. Supporters get ${window} to dispute the proof; if nobody does, it counts as accepted. If the promise breaks, you get all of it back plus a share of the ${bond} bond.`,
    auction: (creator: string) =>
      `This is a paid vote, not a bet: your USDC adds weight to the option you pick, and all of it goes to ${creator} when the wheel stops. Backers win nothing. If the auction is cancelled you get a refund.`,
  },

  tx: {
    confirmInWallet: "Confirm in your wallet",
    notSent: "Transaction not sent",
    signInFailed: "Sign-in was not completed",
  },

  errors: {
    noAnswer: "The server did not answer. Try again.",
    uploadFailed: "The upload failed. Try again.",
    rejected: "You cancelled the request in your wallet. Nothing was sent.",
    noSol:
      "Not enough SOL for the network fee and account rent. The Faucet page tops you up for free.",
    noUsdc: "Not enough USDC in your wallet for this amount. Get test USDC on the Faucet page.",
    expired: "The transaction expired before it was confirmed. Your funds didn't move. Try again.",
    alreadyExists: "That already exists. If you were picking a username, it is taken: try another one.",
    network: "The network did not answer. Check your connection and try again.",
    noWallet: "Connect a wallet first.",
    generic: "The transaction failed and nothing was charged. Try again in a moment.",
    cannotEncode: "Could not encode the image.",
    noCanvas: "Canvas is not available in this browser.",
    notMedia: "Pick a picture or a video.",
    badVideo: "This video cannot be read.",
    /** Program errors by code (6000 + index in `programs/vouch/src/error.rs`). */
    program: {
      6000: "Only the program's upgrade authority can set it up.",
      6001: "Only the admin can change the config.",
      6002: "Only the arbiter can rule on a dispute.",
      6003: "Only the creator of this post can do that.",
      6004: "The app is paused for new posts and contributions. Claims and refunds still work.",
      6005: "Usernames are 3-20 characters: a-z, 0-9 and underscore.",
      6006: "The title must be between 1 and 80 characters.",
      6007: "That amount is below the minimum.",
      6008: "Set a goal above zero.",
      6009: "Pick a deadline between one minute and 180 days from now.",
      6010: "The bond must be at least 10% of the goal.",
      6011: "The review period is out of range.",
      6012: "The delivery period is out of range.",
      6013: "That token account does not belong here.",
      6014: "That action does not apply to this kind of post.",
      6015: "This post is no longer open for contributions. Your funds didn't move.",
      6016: "The post changed state, so this action is not available right now. Refresh and check again.",
      6017: "You can't back your own post.",
      6018: "There is nothing to claim right now.",
      6019: "The goal has not been reached yet, so the escrow stays locked.",
      6020: "Refunds are not open for this post.",
      6021: "This post can no longer be cancelled.",
      6022: "This promise is not waiting for a proof.",
      6023: "This promise is not under review.",
      6024: "You already approved this proof.",
      6025: "Only supporters of this post can vote.",
      6026: "This promise is not disputed.",
      6027: "Add at least two options, or let viewers add their own.",
      6028: "An auction can have at most 16 options.",
      6029: "Option names must be between 1 and 32 characters.",
      6030: "There is already an option with that name.",
      6031: "That option does not exist. Someone may have added one at the same time: try again.",
      6032: "Pick an option to back.",
      6033: "Only auctions have options.",
      6034: "The creator does not accept new options from viewers.",
      6035: "That auction does not belong to this post.",
      6036: "At least two options need backing before the wheel can spin.",
      6037: "This auction is decided by the top option, not by the wheel.",
      6038: "This auction needs the wheel. Request a spin instead.",
      6039: "A spin was requested moments ago. Wait for the oracle before asking again.",
      6040: "The auction is not waiting for randomness.",
      6041: "The faucet is switched off.",
      6042: "This wallet used the faucet recently. Try again in a few minutes.",
      6043: "That amount is too large.",
    } as Record<number, string>,
    /**
     * Sentences the server answers with, by their English text. English needs no entries;
     * a translation maps each one, and anything unlisted is shown as the server wrote it.
     */
    server: {} as Record<string, string>,
    /** The few server sentences that carry a value. */
    serverPatterns: [] as { pattern: RegExp; text: (...groups: string[]) => string }[],
  },
};

export type Dictionary = typeof en;
