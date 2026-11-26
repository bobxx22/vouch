//! Money leaving the escrow: creator claims, supporter refunds, cancellation.

use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    constants::*,
    error::VouchError,
    events::{Claimed, PostStatusChanged, Refunded},
    instructions::shared::{record_broken_promise, transfer_from_vault},
    state::{
        Contribution, FundingMode, GlobalConfig, Post, PostKind, PostStatus, Profile,
        SupporterStats,
    },
};

// ---------------------------------------------------------------------------
// Claim
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct CreatorClaim<'info> {
    pub creator: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    #[account(
        mut,
        seeds = [PROFILE_SEED, creator.key().as_ref()],
        bump = profile.bump
    )]
    pub profile: Account<'info, Profile>,
    #[account(mut, has_one = creator @ VouchError::NotCreator)]
    pub post: Box<Account<'info, Post>>,
    #[account(
        mut,
        seeds = [VAULT_SEED, post.key().as_ref()],
        bump = post.vault_bump
    )]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = creator,
        token::token_program = token_program
    )]
    pub creator_token: Account<'info, TokenAccount>,
    #[account(address = config.mint)]
    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
}

/// Pays the creator whatever the post's state entitles them to:
/// - keep-what-you-raise ask: everything raised so far, at any time;
/// - all-or-nothing ask: everything, once the goal is reached;
/// - approved promise: everything plus the bond;
/// - settled auction: everything;
/// - unfunded or cancelled promise: just the bond.
pub fn handle_creator_claim(ctx: Context<CreatorClaim>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let post_key = ctx.accounts.post.key();
    let post = &mut ctx.accounts.post;
    let profile = &mut ctx.accounts.profile;

    post.sync(now);
    record_broken_promise(post, profile);

    let mut payout: u64 = 0;
    let mut bond: u64 = 0;
    match post.status {
        PostStatus::Active => {
            require!(post.kind == PostKind::Ask, VouchError::InvalidPostStatus);
            payout = post.claimable_amount();
            match post.funding_mode {
                FundingMode::KeepWhatYouRaise => {
                    require!(payout > 0, VouchError::NothingToClaim);
                }
                FundingMode::AllOrNothing => {
                    // Claiming a funded all-or-nothing ask closes it.
                    require!(post.goal_reached(), VouchError::GoalNotReached);
                    post.status = PostStatus::Paid;
                }
            }
        }
        PostStatus::Succeeded => {
            payout = post.claimable_amount();
            if post.kind == PostKind::Promise && !post.bond_returned {
                bond = post.bond_amount;
                post.bond_returned = true;
            }
            post.status = PostStatus::Paid;
        }
        PostStatus::Failed | PostStatus::Cancelled => {
            let bond_due = post.kind == PostKind::Promise
                && !post.bond_slashed
                && !post.bond_returned
                && post.bond_amount > 0;
            require!(bond_due, VouchError::NothingToClaim);
            bond = post.bond_amount;
            post.bond_returned = true;
        }
        _ => return err!(VouchError::InvalidPostStatus),
    }

    // Reputation: each post is counted once, when its first payout happens.
    if !post.outcome_recorded && (payout > 0 || post.status == PostStatus::Paid) {
        match post.kind {
            PostKind::Ask if payout > 0 => {
                profile.asks_funded = profile.asks_funded.saturating_add(1);
                post.outcome_recorded = true;
            }
            PostKind::Promise if post.status == PostStatus::Paid => {
                profile.promises_kept = profile.promises_kept.saturating_add(1);
                post.outcome_recorded = true;
            }
            PostKind::Auction if post.status == PostStatus::Paid => {
                profile.auctions_held = profile.auctions_held.saturating_add(1);
                post.outcome_recorded = true;
            }
            _ => {}
        }
    }

    post.claimed_amount = post
        .claimed_amount
        .checked_add(payout)
        .ok_or(VouchError::MathOverflow)?;
    profile.total_received = profile
        .total_received
        .checked_add(payout)
        .ok_or(VouchError::MathOverflow)?;

    let total = payout.checked_add(bond).ok_or(VouchError::MathOverflow)?;
    transfer_from_vault(
        &ctx.accounts.post,
        &ctx.accounts.vault,
        &ctx.accounts.creator_token,
        &ctx.accounts.mint,
        &ctx.accounts.token_program,
        total,
    )?;

    emit!(Claimed {
        post: post_key,
        creator: ctx.accounts.creator.key(),
        amount: payout,
        bond_returned: bond,
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// Refund
// ---------------------------------------------------------------------------

/// Returns a supporter's contribution once the post failed or was cancelled.
///
/// Permissionless: the tokens can only go to a token account owned by the supporter, and the
/// rent of the closed contribution account goes to the supporter as well, so anyone (the
/// supporter, the creator, a bot) may send this on the supporter's behalf.
#[derive(Accounts)]
pub struct PublicRefundSupporter<'info> {
    /// CHECK: the supporter being refunded; bound to `contribution` through its seeds.
    #[account(mut)]
    pub supporter: UncheckedAccount<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    #[account(mut)]
    pub post: Box<Account<'info, Post>>,
    #[account(
        mut,
        seeds = [PROFILE_SEED, post.creator.as_ref()],
        bump = creator_profile.bump
    )]
    pub creator_profile: Account<'info, Profile>,
    /// Closing the account is what prevents a second refund.
    #[account(
        mut,
        close = supporter,
        seeds = [CONTRIBUTION_SEED, post.key().as_ref(), supporter.key().as_ref()],
        bump = contribution.bump
    )]
    pub contribution: Account<'info, Contribution>,
    #[account(
        mut,
        seeds = [SUPPORTER_SEED, post.creator.as_ref(), supporter.key().as_ref()],
        bump = supporter_stats.bump
    )]
    pub supporter_stats: Account<'info, SupporterStats>,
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
    #[account(address = config.mint)]
    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_public_refund_supporter(ctx: Context<PublicRefundSupporter>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let post_key = ctx.accounts.post.key();
    let post = &mut ctx.accounts.post;

    post.sync(now);
    record_broken_promise(post, &mut ctx.accounts.creator_profile);
    require!(post.is_refundable(), VouchError::RefundNotAvailable);

    let amount = ctx.accounts.contribution.amount;

    // A broken promise pays the bond out pro rata. Rounded down: dust stays in the vault.
    let bond_share = if post.bond_slashed && post.raised_amount > 0 {
        let share = (post.bond_amount as u128)
            .checked_mul(amount as u128)
            .ok_or(VouchError::MathOverflow)?
            / post.raised_amount as u128;
        u64::try_from(share).map_err(|_| VouchError::MathOverflow)?
    } else {
        0
    };

    post.refunded_amount = post
        .refunded_amount
        .checked_add(amount)
        .ok_or(VouchError::MathOverflow)?;

    // Refunded money no longer counts as support.
    let stats = &mut ctx.accounts.supporter_stats;
    stats.total_amount = stats.total_amount.saturating_sub(amount);

    let total = amount.checked_add(bond_share).ok_or(VouchError::MathOverflow)?;
    transfer_from_vault(
        &ctx.accounts.post,
        &ctx.accounts.vault,
        &ctx.accounts.supporter_token,
        &ctx.accounts.mint,
        &ctx.accounts.token_program,
        total,
    )?;

    emit!(Refunded {
        post: post_key,
        supporter: ctx.accounts.supporter.key(),
        amount,
        bond_share,
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// Cancel
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct CreatorCancelPost<'info> {
    pub creator: Signer<'info>,
    #[account(
        mut,
        seeds = [PROFILE_SEED, creator.key().as_ref()],
        bump = profile.bump
    )]
    pub profile: Account<'info, Profile>,
    #[account(mut, has_one = creator @ VouchError::NotCreator)]
    pub post: Box<Account<'info, Post>>,
}

/// Cancels a post and opens refunds.
///
/// - Ask: only before anything was claimed.
/// - Auction: only before the wheel was requested.
/// - Promise: free while the goal is not reached; once it is, cancelling means giving up and
///   the bond goes to the supporters.
pub fn handle_creator_cancel_post(ctx: Context<CreatorCancelPost>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let post_key = ctx.accounts.post.key();
    let post = &mut ctx.accounts.post;
    post.sync(now);

    match (post.kind, post.status) {
        (PostKind::Ask, PostStatus::Active) => {
            require!(post.claimed_amount == 0, VouchError::CannotCancel);
            post.status = PostStatus::Cancelled;
        }
        (PostKind::Auction, PostStatus::Active) => {
            post.status = PostStatus::Cancelled;
        }
        (PostKind::Promise, PostStatus::Active) if !post.goal_reached() => {
            post.status = PostStatus::Cancelled;
        }
        (PostKind::Promise, PostStatus::Active) | (PostKind::Promise, PostStatus::Delivering) => {
            post.bond_slashed = true;
            post.status = PostStatus::Failed;
        }
        _ => return err!(VouchError::CannotCancel),
    }
    record_broken_promise(post, &mut ctx.accounts.profile);

    emit!(PostStatusChanged {
        post: post_key,
        status: post.status,
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// Sync
// ---------------------------------------------------------------------------

/// Permissionless crank: writes any due time-based transition to the account.
/// Never required (every instruction syncs first) but handy for indexers.
#[derive(Accounts)]
pub struct PublicSyncPost<'info> {
    #[account(mut)]
    pub post: Box<Account<'info, Post>>,
    #[account(
        mut,
        seeds = [PROFILE_SEED, post.creator.as_ref()],
        bump = creator_profile.bump
    )]
    pub creator_profile: Account<'info, Profile>,
}

pub fn handle_public_sync_post(ctx: Context<PublicSyncPost>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let post_key = ctx.accounts.post.key();
    let post = &mut ctx.accounts.post;
    let changed = post.sync(now);
    record_broken_promise(post, &mut ctx.accounts.creator_profile);
    if changed {
        emit!(PostStatusChanged {
            post: post_key,
            status: post.status,
        });
    }
    Ok(())
}
