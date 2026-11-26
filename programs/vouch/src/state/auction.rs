use anchor_lang::prelude::*;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum AuctionMode {
    /// Options are knocked out one per round; the chance to be knocked out is inversely
    /// proportional to the backing. Last one standing wins.
    WheelElimination,
    /// One spin; the chance to win is proportional to the backing.
    WheelInstant,
    /// The option with the largest backing wins. No randomness.
    TopWins,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug, InitSpace)]
pub struct AuctionOption {
    /// Total tokens backing this option. This is its weight on the wheel.
    pub amount: u64,
    /// Number of contributions made to this option.
    pub backers: u32,
    #[max_len(32)]
    pub label: String,
}

/// Auction-specific state of a post. PDA: `["auction", post]`.
///
/// Backers never receive anything from an auction: all tokens go to the creator.
/// The wheel only decides which option the creator has to honour.
#[account]
#[derive(InitSpace)]
pub struct Auction {
    pub post: Pubkey,
    pub mode: AuctionMode,
    /// Whether supporters may add their own options.
    pub allow_viewer_options: bool,
    /// Smallest contribution accepted.
    pub min_contribution: u64,
    /// Smallest contribution that may introduce a new option.
    pub new_option_min: u64,
    pub settled_ts: i64,
    /// VRF output the result was derived from. All zeroes for `TopWins`.
    pub randomness: [u8; 32],
    /// Index into `options`, or `NO_WINNER` until settled.
    pub winner_index: u8,
    pub bump: u8,
    pub _reserved: [u8; 32],
    /// Option indices in knock-out order (elimination mode only).
    #[max_len(16)]
    pub elimination_order: Vec<u8>,
    #[max_len(16)]
    pub options: Vec<AuctionOption>,
}

impl Auction {
    pub fn amounts(&self) -> Vec<u64> {
        self.options.iter().map(|option| option.amount).collect()
    }
}
