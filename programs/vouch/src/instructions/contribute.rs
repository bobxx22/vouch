use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    constants::*,
    error::VouchError,
    events::Contributed,
    instructions::shared::{push_option, transfer_to_vault},
    state::{Auction, Contribution, GlobalConfig, Post, PostKind, PostStatus, SupporterStats},
};

/// Puts tokens into a post's escrow.
///
/// One instruction serves all three kinds of post. For auctions the supporter also picks the
/// option to back (and may introduce a new one when the creator allows it).
///
/// `contribution` and `supporter_stats` use `init_if_needed` on purpose: both are additive
/// counters at PDAs derived from the signer, and the handler never overwrites an existing
/// total, so re-running the "init" path cannot reset or hijack anything.
#[derive(Accounts)]
pub struct SupporterContribute<'info> {
    #[account(mut)]
    pub supporter: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    #[account(mut)]
    pub post: Box<Account<'info, Post>>,
    /// Required when the post is an auction.
    #[account(
        mut,
        seeds = [AUCTION_SEED, post.key().as_ref()],
        bump = auction.bump
    )]
    pub auction: Option<Box<Account<'info, Auction>>>,
    #[account(
        mut,
        seeds = [VAULT_SEED, post.key().as_ref()],
        bump = post.vault_bump
    )]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = supporter,
        token::token_program = token_program
    )]
    pub supporter_token: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = supporter,
        space = 8 + Contribution::INIT_SPACE,
        seeds = [CONTRIBUTION_SEED, post.key().as_ref(), supporter.key().as_ref()],
        bump
    )]
    pub contribution: Account<'info, Contribution>,
    #[account(
        init_if_needed,
        payer = supporter,
        space = 8 + SupporterStats::INIT_SPACE,
        seeds = [SUPPORTER_SEED, post.creator.as_ref(), supporter.key().as_ref()],
        bump
    )]
    pub supporter_stats: Account<'info, SupporterStats>,
    #[account(address = config.mint)]
    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_supporter_contribute(
    ctx: Context<SupporterContribute>,
    amount: u64,
    option_index: Option<u8>,
    new_option_label: Option<String>,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let supporter_key = ctx.accounts.supporter.key();
    let post_key = ctx.accounts.post.key();

    require!(!ctx.accounts.config.paused, VouchError::Paused);
    require!(amount >= MIN_AMOUNT, VouchError::AmountTooSmall);

    let post = &mut ctx.accounts.post;
    post.sync(now);
    require!(
        post.status == PostStatus::Active && now < post.deadline_ts,
        VouchError::PostNotActive
    );
    require_keys_neq!(supporter_key, post.creator, VouchError::SelfContribution);

    let mut backed_option = u8::MAX;
    if post.kind == PostKind::Auction {
        let auction = ctx
            .accounts
            .auction
            .as_mut()
            .ok_or(VouchError::AuctionMismatch)?;
        require!(amount >= auction.min_contribution, VouchError::AmountTooSmall);

        let index = option_index.ok_or(VouchError::OptionRequired)? as usize;
        if let Some(label) = new_option_label {
            require!(auction.allow_viewer_options, VouchError::ViewerOptionsDisabled);
            require!(amount >= auction.new_option_min, VouchError::AmountTooSmall);
            // The caller states the index the new option must get, so two viewers racing to
            // add an option cannot end up backing each other's entry.
            require!(index == auction.options.len(), VouchError::InvalidOptionIndex);
            push_option(auction, label)?;
        }
        let option = auction
            .options
            .get_mut(index)
            .ok_or(VouchError::InvalidOptionIndex)?;
        option.amount = option
            .amount
            .checked_add(amount)
            .ok_or(VouchError::MathOverflow)?;
        option.backers = option.backers.saturating_add(1);
        backed_option = index as u8;
    } else {
        require!(
            option_index.is_none() && new_option_label.is_none(),
            VouchError::OptionNotExpected
        );
    }

    transfer_to_vault(
        &ctx.accounts.supporter,
        &ctx.accounts.supporter_token,
        &ctx.accounts.vault,
        &ctx.accounts.mint,
        &ctx.accounts.token_program,
        amount,
    )?;

    let contribution = &mut ctx.accounts.contribution;
    if contribution.supporter == Pubkey::default() {
        // First contribution of this wallet to this post.
        contribution.post = post_key;
        contribution.supporter = supporter_key;
        contribution.first_ts = now;
        contribution.bump = ctx.bumps.contribution;
        post.supporter_count = post.supporter_count.saturating_add(1);
    }
    contribution.amount = contribution
        .amount
        .checked_add(amount)
        .ok_or(VouchError::MathOverflow)?;
    contribution.last_ts = now;

    ctx.accounts.supporter_stats.record(
        post.creator,
        supporter_key,
        amount,
        now,
        ctx.bumps.supporter_stats,
    );

    post.raised_amount = post
        .raised_amount
        .checked_add(amount)
        .ok_or(VouchError::MathOverflow)?;

    emit!(Contributed {
        post: post_key,
        creator: post.creator,
        supporter: supporter_key,
        amount,
        option_index: backed_option,
        raised_amount: post.raised_amount,
    });
    Ok(())
}
