use anchor_lang::prelude::*;

use crate::constants::{ARBITER_TIMEOUT_SECS, AUCTION_GRACE_SECS};

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum PostKind {
    /// A request for help.
    Ask,
    /// "I will do X if you fund it": bonded, proven and reviewed.
    Promise,
    /// Paid vote between options, finished by a wheel.
    Auction,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum FundingMode {
    /// The creator can claim whatever was raised.
    KeepWhatYouRaise,
    /// The creator gets paid only if the goal is reached; otherwise supporters refund themselves.
    AllOrNothing,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum PostStatus {
    /// Open for contributions.
    Active,
    /// Promise only: funded, waiting for the creator's proof.
    Delivering,
    /// Promise only: proof submitted, supporters review it.
    InReview,
    /// Promise only: a supporter disputed the proof, the arbiter decides.
    Disputed,
    /// Auction only: randomness requested, waiting for the oracle callback.
    Spinning,
    /// The creator can claim the escrow.
    Succeeded,
    /// The creator claimed everything. Terminal.
    Paid,
    /// Supporters can refund themselves (missed goal, broken promise, abandoned auction).
    Failed,
    /// The creator cancelled; supporters can refund themselves.
    Cancelled,
}

/// A post and the bookkeeping of its escrow. PDA: `["post", creator, id]`.
///
/// Tokens sit in a vault token account (`["vault", post]`) whose authority is this PDA.
/// Amounts are tracked here and never derived from the vault balance, so tokens sent to the
/// vault directly cannot distort the accounting.
#[account]
#[derive(InitSpace)]
pub struct Post {
    pub creator: Pubkey,
    /// Sequential per creator.
    pub id: u64,
    pub kind: PostKind,
    pub status: PostStatus,
    /// Asks choose; promises are always all-or-nothing, auctions always keep what they raise.
    pub funding_mode: FundingMode,
    pub bump: u8,
    pub vault_bump: u8,

    pub goal_amount: u64,
    /// Sum of all contributions ever made (refunds do not reduce it).
    pub raised_amount: u64,
    /// Paid out to the creator so far (excluding the bond).
    pub claimed_amount: u64,
    /// Returned to supporters so far (excluding bond shares).
    pub refunded_amount: u64,
    pub supporter_count: u32,

    pub created_ts: i64,
    /// Contributions close at this time.
    pub deadline_ts: i64,
    /// SHA-256 of the off-chain post content (description, media), binding it to this account.
    pub content_hash: [u8; 32],

    // -- promise -------------------------------------------------------------
    /// Creator's own tokens locked in the vault as a guarantee.
    pub bond_amount: u64,
    /// The proof must be submitted before this time.
    pub deliver_by_ts: i64,
    /// Length of the review window that starts when the proof is submitted.
    pub review_secs: i64,
    pub review_deadline_ts: i64,
    /// SHA-256 of the proof file.
    pub proof_hash: [u8; 32],
    pub proof_ts: i64,
    /// Sum of the contributions of supporters who approved the proof.
    pub approve_amount: u64,
    pub disputed_by: Pubkey,
    pub dispute_ts: i64,
    /// True once the promise is broken: supporters get the bond on top of their refund.
    pub bond_slashed: bool,
    /// True once the bond went back to the creator.
    pub bond_returned: bool,
    /// True once the outcome was written to the creator's profile counters.
    pub outcome_recorded: bool,

    // -- auction -------------------------------------------------------------
    /// When randomness was first requested. If the oracle never answers, refunds open
    /// `AUCTION_GRACE_SECS` after this moment, however often the creator asks again.
    pub spin_requested_ts: i64,
    /// When randomness was last requested: the wait before asking again counts from here.
    pub last_spin_ts: i64,

    pub _reserved: [u8; 56],
    #[max_len(80)]
    pub title: String,
}

impl Post {
    /// Applies every time-based transition that is due and returns whether the status changed.
    ///
    /// Every instruction that touches a post calls this first, so the stored status is always
    /// up to date before any rule is checked. The web app mirrors the same function to display
    /// the effective status of posts nobody has touched since a deadline passed.
    pub fn sync(&mut self, now: i64) -> bool {
        let before = self.status;
        // A promise can go Active -> Delivering -> Failed in one call, hence the loop.
        loop {
            let next = self.next_status(now);
            if next == self.status {
                break;
            }
            self.status = next;
        }
        before != self.status
    }

    fn next_status(&mut self, now: i64) -> PostStatus {
        match (self.kind, self.status) {
            (PostKind::Ask, PostStatus::Active) if now >= self.deadline_ts => {
                match self.funding_mode {
                    FundingMode::KeepWhatYouRaise => PostStatus::Succeeded,
                    FundingMode::AllOrNothing if self.raised_amount >= self.goal_amount => {
                        PostStatus::Succeeded
                    }
                    FundingMode::AllOrNothing => PostStatus::Failed,
                }
            }

            (PostKind::Promise, PostStatus::Active) if now >= self.deadline_ts => {
                if self.raised_amount >= self.goal_amount {
                    PostStatus::Delivering
                } else {
                    // Never funded: nothing was promised, the bond is not at risk.
                    PostStatus::Failed
                }
            }
            (PostKind::Promise, PostStatus::Delivering) if now > self.deliver_by_ts => {
                self.bond_slashed = true;
                PostStatus::Failed
            }
            (PostKind::Promise, PostStatus::InReview) if self.review_passed(now) => {
                PostStatus::Succeeded
            }
            (PostKind::Promise, PostStatus::Disputed)
                if now >= self.dispute_ts.saturating_add(ARBITER_TIMEOUT_SECS) =>
            {
                // No ruling in time: unwind without punishing anyone.
                PostStatus::Failed
            }

            (PostKind::Auction, PostStatus::Active)
                if now >= self.deadline_ts.saturating_add(AUCTION_GRACE_SECS) =>
            {
                PostStatus::Failed
            }
            (PostKind::Auction, PostStatus::Spinning)
                if now >= self.spin_requested_ts.saturating_add(AUCTION_GRACE_SECS) =>
            {
                PostStatus::Failed
            }

            (_, status) => status,
        }
    }

    /// A proof is accepted when
    /// - every supporter approved it (nobody is left to object), or
    /// - a majority by contributed amount approved it and half of the review window has passed
    ///   (the wait keeps a creator from self-funding a majority and paying out instantly), or
    /// - the review window ended without a dispute.
    fn review_passed(&self, now: i64) -> bool {
        if now >= self.review_deadline_ts {
            return true;
        }
        if self.raised_amount == 0 {
            return false;
        }
        if self.approve_amount >= self.raised_amount {
            return true;
        }
        let majority = (self.approve_amount as u128) * 2 > self.raised_amount as u128;
        let challenge_end = self.proof_ts.saturating_add(self.review_secs / 2);
        majority && now >= challenge_end
    }

    /// Whether the goal is reached. Auctions have no goal.
    pub fn goal_reached(&self) -> bool {
        self.raised_amount >= self.goal_amount
    }

    /// Tokens the creator can claim right now (the bond is handled separately).
    pub fn claimable_amount(&self) -> u64 {
        self.raised_amount
            .saturating_sub(self.claimed_amount)
            .saturating_sub(self.refunded_amount)
    }

    /// Whether supporters can take their money back.
    pub fn is_refundable(&self) -> bool {
        matches!(self.status, PostStatus::Failed | PostStatus::Cancelled)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn post(kind: PostKind, funding_mode: FundingMode) -> Post {
        Post {
            creator: Pubkey::default(),
            id: 0,
            kind,
            status: PostStatus::Active,
            funding_mode,
            bump: 0,
            vault_bump: 0,
            goal_amount: 100,
            raised_amount: 0,
            claimed_amount: 0,
            refunded_amount: 0,
            supporter_count: 0,
            created_ts: 0,
            deadline_ts: 1_000,
            content_hash: [0; 32],
            bond_amount: 10,
            deliver_by_ts: 2_000,
            review_secs: 600,
            review_deadline_ts: 0,
            proof_hash: [0; 32],
            proof_ts: 0,
            approve_amount: 0,
            disputed_by: Pubkey::default(),
            dispute_ts: 0,
            bond_slashed: false,
            bond_returned: false,
            outcome_recorded: false,
            spin_requested_ts: 0,
            last_spin_ts: 0,
            _reserved: [0; 56],
            title: String::new(),
        }
    }

    #[test]
    fn all_or_nothing_ask_fails_below_goal() {
        let mut p = post(PostKind::Ask, FundingMode::AllOrNothing);
        p.raised_amount = 99;
        assert!(!p.sync(999));
        assert!(p.sync(1_000));
        assert_eq!(p.status, PostStatus::Failed);
        assert!(p.is_refundable());
    }

    #[test]
    fn all_or_nothing_ask_succeeds_at_goal() {
        let mut p = post(PostKind::Ask, FundingMode::AllOrNothing);
        p.raised_amount = 100;
        p.sync(1_000);
        assert_eq!(p.status, PostStatus::Succeeded);
    }

    #[test]
    fn keep_what_you_raise_always_succeeds() {
        let mut p = post(PostKind::Ask, FundingMode::KeepWhatYouRaise);
        p.raised_amount = 1;
        p.sync(5_000);
        assert_eq!(p.status, PostStatus::Succeeded);
    }

    #[test]
    fn unfunded_promise_fails_without_slash() {
        let mut p = post(PostKind::Promise, FundingMode::AllOrNothing);
        p.raised_amount = 50;
        p.sync(10_000);
        assert_eq!(p.status, PostStatus::Failed);
        assert!(!p.bond_slashed);
    }

    #[test]
    fn funded_promise_waits_for_proof_then_breaks() {
        let mut p = post(PostKind::Promise, FundingMode::AllOrNothing);
        p.raised_amount = 100;
        p.sync(1_500);
        assert_eq!(p.status, PostStatus::Delivering);
        assert!(!p.bond_slashed);
        // Both transitions in a single call when nobody touched the post in between.
        let mut q = post(PostKind::Promise, FundingMode::AllOrNothing);
        q.raised_amount = 100;
        q.sync(2_001);
        assert_eq!(q.status, PostStatus::Failed);
        assert!(q.bond_slashed);
    }

    #[test]
    fn review_rules() {
        let mut p = post(PostKind::Promise, FundingMode::AllOrNothing);
        p.raised_amount = 100;
        p.status = PostStatus::InReview;
        p.proof_ts = 1_200;
        p.review_deadline_ts = 1_800;

        // No votes: stays in review until the window ends.
        assert!(!p.sync(1_799));

        // Majority has to wait for half of the window.
        p.approve_amount = 51;
        assert!(!p.sync(1_499));
        assert!(p.sync(1_500));
        assert_eq!(p.status, PostStatus::Succeeded);

        // Exactly half is not a majority.
        let mut q = post(PostKind::Promise, FundingMode::AllOrNothing);
        q.raised_amount = 100;
        q.status = PostStatus::InReview;
        q.proof_ts = 1_200;
        q.review_deadline_ts = 1_800;
        q.approve_amount = 50;
        assert!(!q.sync(1_700));

        // Unanimous approval is immediate.
        q.approve_amount = 100;
        assert!(q.sync(1_201));
        assert_eq!(q.status, PostStatus::Succeeded);

        // Silence approves.
        let mut r = post(PostKind::Promise, FundingMode::AllOrNothing);
        r.raised_amount = 100;
        r.status = PostStatus::InReview;
        r.proof_ts = 1_200;
        r.review_deadline_ts = 1_800;
        assert!(r.sync(1_800));
        assert_eq!(r.status, PostStatus::Succeeded);
    }

    #[test]
    fn stale_dispute_unwinds_without_slash() {
        let mut p = post(PostKind::Promise, FundingMode::AllOrNothing);
        p.status = PostStatus::Disputed;
        p.dispute_ts = 5_000;
        assert!(!p.sync(5_000 + ARBITER_TIMEOUT_SECS - 1));
        assert!(p.sync(5_000 + ARBITER_TIMEOUT_SECS));
        assert_eq!(p.status, PostStatus::Failed);
        assert!(!p.bond_slashed);
    }

    #[test]
    fn abandoned_auction_becomes_refundable() {
        let mut p = post(PostKind::Auction, FundingMode::KeepWhatYouRaise);
        assert!(!p.sync(1_000 + AUCTION_GRACE_SECS - 1));
        assert!(p.sync(1_000 + AUCTION_GRACE_SECS));
        assert_eq!(p.status, PostStatus::Failed);

        let mut q = post(PostKind::Auction, FundingMode::KeepWhatYouRaise);
        q.status = PostStatus::Spinning;
        q.spin_requested_ts = 900;
        assert!(q.sync(900 + AUCTION_GRACE_SECS));
        assert_eq!(q.status, PostStatus::Failed);
    }
}
