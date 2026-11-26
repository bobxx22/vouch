use anchor_lang::prelude::*;

/// Program-wide settings. Single PDA: `["config"]`.
///
/// The PDA is also the mint authority of the devnet test token, which is what lets the
/// faucet instruction mint without any server-side key.
#[account]
#[derive(InitSpace)]
pub struct GlobalConfig {
    /// Can update this config.
    pub admin: Pubkey,
    /// Rules on disputed promises.
    pub arbiter: Pubkey,
    /// The only token the program accepts (USDC, or the devnet test mint).
    pub mint: Pubkey,
    /// Kill switch: blocks new posts, contributions and tips. Claims and refunds always work.
    pub paused: bool,
    /// Tokens minted per faucet claim, in base units. Zero disables the faucet.
    pub faucet_amount: u64,
    /// Minimum seconds between two faucet claims of the same wallet.
    pub faucet_cooldown_secs: i64,
    pub bump: u8,
    pub _reserved: [u8; 64],
}
