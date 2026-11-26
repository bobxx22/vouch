use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, MintTo, Token, TokenAccount};

use crate::{
    constants::*,
    error::VouchError,
    state::{FaucetReceipt, GlobalConfig},
};

/// Mints test tokens to any wallet, rate-limited per recipient.
///
/// Works only while the config PDA is the mint authority, which is the case for the devnet
/// test mint and never for real USDC.
#[derive(Accounts)]
pub struct PublicClaimFaucet<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: any wallet can receive test tokens; it is only a PDA seed and a token account owner.
    pub recipient: UncheckedAccount<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    #[account(mut, address = config.mint)]
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = recipient,
        token::token_program = token_program
    )]
    pub recipient_token: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + FaucetReceipt::INIT_SPACE,
        seeds = [FAUCET_SEED, recipient.key().as_ref()],
        bump
    )]
    pub receipt: Account<'info, FaucetReceipt>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_public_claim_faucet(ctx: Context<PublicClaimFaucet>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let config = &ctx.accounts.config;
    require!(config.faucet_amount > 0, VouchError::FaucetDisabled);

    let receipt = &mut ctx.accounts.receipt;
    if receipt.total_claimed > 0 {
        let next_claim_ts = receipt
            .last_claim_ts
            .checked_add(config.faucet_cooldown_secs)
            .ok_or(VouchError::MathOverflow)?;
        require!(now >= next_claim_ts, VouchError::FaucetCooldown);
    }
    receipt.last_claim_ts = now;
    receipt.total_claimed = receipt
        .total_claimed
        .checked_add(config.faucet_amount)
        .ok_or(VouchError::MathOverflow)?;
    receipt.bump = ctx.bumps.receipt;

    let signer_seeds: &[&[u8]] = &[CONFIG_SEED, &[config.bump]];
    token::mint_to(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            MintTo {
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.recipient_token.to_account_info(),
                authority: ctx.accounts.config.to_account_info(),
            },
            &[signer_seeds],
        ),
        config.faucet_amount,
    )
}
