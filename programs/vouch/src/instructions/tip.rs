use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::{
    constants::*,
    error::VouchError,
    events::Tipped,
    state::{GlobalConfig, Profile, SupporterStats},
};

/// Sends tokens straight to a creator (no escrow) and counts them as support.
#[derive(Accounts)]
pub struct SupporterTipCreator<'info> {
    #[account(mut)]
    pub supporter: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    #[account(mut)]
    pub creator_profile: Account<'info, Profile>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = creator_profile.authority,
        token::token_program = token_program
    )]
    pub creator_token: Account<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = supporter,
        token::token_program = token_program
    )]
    pub supporter_token: Account<'info, TokenAccount>,
    /// Additive counter at a PDA derived from the signer; see `SupporterContribute`.
    #[account(
        init_if_needed,
        payer = supporter,
        space = 8 + SupporterStats::INIT_SPACE,
        seeds = [SUPPORTER_SEED, creator_profile.authority.as_ref(), supporter.key().as_ref()],
        bump
    )]
    pub supporter_stats: Account<'info, SupporterStats>,
    #[account(address = config.mint)]
    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_supporter_tip_creator(ctx: Context<SupporterTipCreator>, amount: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let supporter_key = ctx.accounts.supporter.key();
    let creator_key = ctx.accounts.creator_profile.authority;

    require!(!ctx.accounts.config.paused, VouchError::Paused);
    require!(amount >= MIN_AMOUNT, VouchError::AmountTooSmall);
    require_keys_neq!(supporter_key, creator_key, VouchError::SelfContribution);

    token::transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.supporter_token.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.creator_token.to_account_info(),
                authority: ctx.accounts.supporter.to_account_info(),
            },
        ),
        amount,
        ctx.accounts.mint.decimals,
    )?;

    let stats = &mut ctx.accounts.supporter_stats;
    stats.record(creator_key, supporter_key, amount, now, ctx.bumps.supporter_stats);

    let profile = &mut ctx.accounts.creator_profile;
    profile.total_tips = profile
        .total_tips
        .checked_add(amount)
        .ok_or(VouchError::MathOverflow)?;
    profile.total_received = profile
        .total_received
        .checked_add(amount)
        .ok_or(VouchError::MathOverflow)?;

    emit!(Tipped {
        creator: creator_key,
        supporter: supporter_key,
        amount,
        total_amount: stats.total_amount,
    });
    Ok(())
}
