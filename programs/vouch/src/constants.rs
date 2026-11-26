use anchor_lang::prelude::*;

// ---------------------------------------------------------------------------
// PDA seeds
// ---------------------------------------------------------------------------

#[constant]
pub const CONFIG_SEED: &[u8] = b"config";
#[constant]
pub const PROFILE_SEED: &[u8] = b"profile";
#[constant]
pub const USERNAME_SEED: &[u8] = b"username";
#[constant]
pub const POST_SEED: &[u8] = b"post";
#[constant]
pub const VAULT_SEED: &[u8] = b"vault";
#[constant]
pub const AUCTION_SEED: &[u8] = b"auction";
#[constant]
pub const CONTRIBUTION_SEED: &[u8] = b"contribution";
#[constant]
pub const SUPPORTER_SEED: &[u8] = b"supporter";
#[constant]
pub const FAUCET_SEED: &[u8] = b"faucet";

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------

/// Usernames are 3..=20 characters of `a-z`, `0-9` and `_`.
#[constant]
pub const MIN_USERNAME_LEN: u8 = 3;
#[constant]
pub const MAX_USERNAME_LEN: u8 = 20;

#[constant]
pub const MAX_TITLE_LEN: u8 = 80;

/// Auction options: at most 16, labels up to 32 bytes.
#[constant]
pub const MAX_OPTIONS: u8 = 16;
#[constant]
pub const MAX_OPTION_LABEL_LEN: u8 = 32;

/// Smallest contribution or tip, in token base units (0.01 USDC with 6 decimals).
#[constant]
pub const MIN_AMOUNT: u64 = 10_000;

/// A post stays open between one minute and 180 days.
#[constant]
pub const MIN_DURATION_SECS: i64 = 60;
#[constant]
pub const MAX_DURATION_SECS: i64 = 180 * 24 * 60 * 60;

/// A promise creator locks at least 10% of the goal as a bond.
#[constant]
pub const MIN_BOND_BPS: u64 = 1_000;
pub const BPS_DENOMINATOR: u64 = 10_000;

/// Supporters get between one minute and 30 days to review a submitted proof.
#[constant]
pub const MIN_REVIEW_SECS: i64 = 60;
#[constant]
pub const MAX_REVIEW_SECS: i64 = 30 * 24 * 60 * 60;

/// Time the creator has to deliver after funding closes: one minute to 365 days.
#[constant]
pub const MIN_DELIVERY_SECS: i64 = 60;
#[constant]
pub const MAX_DELIVERY_SECS: i64 = 365 * 24 * 60 * 60;

/// If the arbiter does not rule on a dispute within 14 days the promise is unwound:
/// supporters are refunded and the bond goes back to the creator.
#[constant]
pub const ARBITER_TIMEOUT_SECS: i64 = 14 * 24 * 60 * 60;

/// An auction whose creator never finishes it becomes refundable 7 days after its deadline
/// (or 7 days after the first randomness request, if no answer ever arrives).
#[constant]
pub const AUCTION_GRACE_SECS: i64 = 7 * 24 * 60 * 60;

/// A randomness request expires on the oracle queue after 120 s; the creator may ask again after this.
#[constant]
pub const SPIN_RETRY_SECS: i64 = 150;

/// Fixed-point scale of the elimination wheel: `weight = WHEEL_WEIGHT_SCALE / amount`.
pub const WHEEL_WEIGHT_SCALE: u64 = 1 << 60;

/// `winner_index` value while an auction has no winner yet.
#[constant]
pub const NO_WINNER: u8 = u8::MAX;
