use anchor_lang::prelude::*;

use crate::state::{PostKind, PostStatus};

#[event]
pub struct ProfileCreated {
    pub authority: Pubkey,
    pub username: String,
}

#[event]
pub struct PostCreated {
    pub post: Pubkey,
    pub creator: Pubkey,
    pub kind: PostKind,
    pub goal_amount: u64,
    pub deadline_ts: i64,
}

#[event]
pub struct Contributed {
    pub post: Pubkey,
    pub creator: Pubkey,
    pub supporter: Pubkey,
    pub amount: u64,
    /// Auction option that was backed, `u8::MAX` for asks and promises.
    pub option_index: u8,
    pub raised_amount: u64,
}

#[event]
pub struct Claimed {
    pub post: Pubkey,
    pub creator: Pubkey,
    pub amount: u64,
    pub bond_returned: u64,
}

#[event]
pub struct Refunded {
    pub post: Pubkey,
    pub supporter: Pubkey,
    pub amount: u64,
    pub bond_share: u64,
}

#[event]
pub struct PostStatusChanged {
    pub post: Pubkey,
    pub status: PostStatus,
}

#[event]
pub struct ProofSubmitted {
    pub post: Pubkey,
    pub proof_hash: [u8; 32],
    pub review_deadline_ts: i64,
}

#[event]
pub struct ProofApproved {
    pub post: Pubkey,
    pub supporter: Pubkey,
    pub approve_amount: u64,
}

#[event]
pub struct PromiseDisputed {
    pub post: Pubkey,
    pub supporter: Pubkey,
    pub reason_hash: [u8; 32],
}

#[event]
pub struct DisputeResolved {
    pub post: Pubkey,
    pub creator_wins: bool,
}

#[event]
pub struct SpinRequested {
    pub post: Pubkey,
    pub caller_seed: [u8; 32],
}

#[event]
pub struct AuctionSettled {
    pub post: Pubkey,
    pub randomness: [u8; 32],
    pub elimination_order: Vec<u8>,
    pub winner_index: u8,
}

#[event]
pub struct Tipped {
    pub creator: Pubkey,
    pub supporter: Pubkey,
    pub amount: u64,
    pub total_amount: u64,
}
