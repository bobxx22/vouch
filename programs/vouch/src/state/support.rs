use anchor_lang::prelude::*;

/// What one supporter put into one post. PDA: `["contribution", post, supporter]`.
///
/// Closed (rent back to the supporter) when the contribution is refunded.
#[account]
#[derive(InitSpace)]
pub struct Contribution {
    pub post: Pubkey,
    pub supporter: Pubkey,
    /// Total contributed to this post.
    pub amount: u64,
    /// Promise review: whether this supporter approved the proof.
    pub approved: bool,
    pub first_ts: i64,
    pub last_ts: i64,
    pub bump: u8,
}

/// Lifetime support from one wallet to one creator. PDA: `["supporter", creator, supporter]`.
///
/// Updated by contributions and tips, reduced by refunds. Story gating reads this account:
/// "supporters who gave me at least $X" is a single on-chain number.
#[account]
#[derive(InitSpace)]
pub struct SupporterStats {
    pub creator: Pubkey,
    pub supporter: Pubkey,
    /// Contributions plus tips minus refunds, in token base units.
    pub total_amount: u64,
    /// Number of contributions and tips.
    pub tx_count: u32,
    pub first_ts: i64,
    pub last_ts: i64,
    pub bump: u8,
}

impl SupporterStats {
    pub fn record(&mut self, creator: Pubkey, supporter: Pubkey, amount: u64, now: i64, bump: u8) {
        if self.supporter == Pubkey::default() {
            // First use of a freshly created (zeroed) account.
            self.creator = creator;
            self.supporter = supporter;
            self.first_ts = now;
            self.bump = bump;
        }
        self.total_amount = self.total_amount.saturating_add(amount);
        self.tx_count = self.tx_count.saturating_add(1);
        self.last_ts = now;
    }
}

/// Faucet rate limit of one wallet. PDA: `["faucet", recipient]`.
#[account]
#[derive(InitSpace)]
pub struct FaucetReceipt {
    pub last_claim_ts: i64,
    pub total_claimed: u64,
    pub bump: u8,
}
