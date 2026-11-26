use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    constants::*,
    error::VouchError,
    events::PostCreated,
    instructions::shared::{init_post, push_option, transfer_to_vault, NewPost},
    state::{Auction, AuctionMode, FundingMode, GlobalConfig, Post, PostKind, Profile},
};

// ---------------------------------------------------------------------------
// Ask
// ---------------------------------------------------------------------------

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct CreateAskArgs {
    pub title: String,
    pub content_hash: [u8; 32],
    pub goal_amount: u64,
    pub deadline_ts: i64,
    pub funding_mode: FundingMode,
}

#[derive(Accounts)]
pub struct CreatorCreateAsk<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    #[account(
        mut,
        seeds = [PROFILE_SEED, creator.key().as_ref()],
        bump = profile.bump
    )]
    pub profile: Account<'info, Profile>,
    #[account(
        init,
        payer = creator,
        space = 8 + Post::INIT_SPACE,
        seeds = [POST_SEED, creator.key().as_ref(), &profile.post_count.to_le_bytes()],
        bump
    )]
    pub post: Box<Account<'info, Post>>,
    /// Escrow of this post; only the post PDA can move tokens out of it.
    #[account(
        init,
        payer = creator,
        seeds = [VAULT_SEED, post.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = post,
        token::token_program = token_program
    )]
    pub vault: Account<'info, TokenAccount>,
    #[account(address = config.mint)]
    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_creator_create_ask(ctx: Context<CreatorCreateAsk>, args: CreateAskArgs) -> Result<()> {
    require!(!ctx.accounts.config.paused, VouchError::Paused);
    require!(args.goal_amount >= MIN_AMOUNT, VouchError::InvalidGoal);

    let now = Clock::get()?.unix_timestamp;
    init_post(
        &mut ctx.accounts.post,
        &mut ctx.accounts.profile,
        now,
        ctx.bumps.post,
        ctx.bumps.vault,
        NewPost {
            kind: PostKind::Ask,
            funding_mode: args.funding_mode,
            title: args.title,
            content_hash: args.content_hash,
            goal_amount: args.goal_amount,
            deadline_ts: args.deadline_ts,
            bond_amount: 0,
            deliver_by_ts: 0,
            review_secs: 0,
        },
    )?;

    emit!(PostCreated {
        post: ctx.accounts.post.key(),
        creator: ctx.accounts.creator.key(),
        kind: PostKind::Ask,
        goal_amount: args.goal_amount,
        deadline_ts: args.deadline_ts,
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// Promise
// ---------------------------------------------------------------------------

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct CreatePromiseArgs {
    pub title: String,
    pub content_hash: [u8; 32],
    pub goal_amount: u64,
    /// Funding closes at this time.
    pub deadline_ts: i64,
    /// Creator's own tokens locked as a guarantee; at least 10% of the goal.
    pub bond_amount: u64,
    /// Seconds after the funding deadline within which the proof must be submitted.
    pub delivery_secs: i64,
    /// Length of the supporters' review window.
    pub review_secs: i64,
}

#[derive(Accounts)]
pub struct CreatorCreatePromise<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    #[account(
        mut,
        seeds = [PROFILE_SEED, creator.key().as_ref()],
        bump = profile.bump
    )]
    pub profile: Account<'info, Profile>,
    #[account(
        init,
        payer = creator,
        space = 8 + Post::INIT_SPACE,
        seeds = [POST_SEED, creator.key().as_ref(), &profile.post_count.to_le_bytes()],
        bump
    )]
    pub post: Box<Account<'info, Post>>,
    #[account(
        init,
        payer = creator,
        seeds = [VAULT_SEED, post.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = post,
        token::token_program = token_program
    )]
    pub vault: Account<'info, TokenAccount>,
    /// The bond is taken from here.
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
    pub system_program: Program<'info, System>,
}

pub fn handle_creator_create_promise(
    ctx: Context<CreatorCreatePromise>,
    args: CreatePromiseArgs,
) -> Result<()> {
    require!(!ctx.accounts.config.paused, VouchError::Paused);
    require!(args.goal_amount >= MIN_AMOUNT, VouchError::InvalidGoal);
    require!(
        (MIN_REVIEW_SECS..=MAX_REVIEW_SECS).contains(&args.review_secs),
        VouchError::InvalidReviewPeriod
    );
    require!(
        (MIN_DELIVERY_SECS..=MAX_DELIVERY_SECS).contains(&args.delivery_secs),
        VouchError::InvalidDeliveryPeriod
    );

    // Minimum bond, rounded up so that tiny goals cannot dodge it.
    let min_bond = (args.goal_amount as u128)
        .checked_mul(MIN_BOND_BPS as u128)
        .ok_or(VouchError::MathOverflow)?
        .div_ceil(BPS_DENOMINATOR as u128);
    require!(args.bond_amount as u128 >= min_bond, VouchError::BondTooSmall);

    let now = Clock::get()?.unix_timestamp;
    let deliver_by_ts = args
        .deadline_ts
        .checked_add(args.delivery_secs)
        .ok_or(VouchError::MathOverflow)?;

    init_post(
        &mut ctx.accounts.post,
        &mut ctx.accounts.profile,
        now,
        ctx.bumps.post,
        ctx.bumps.vault,
        NewPost {
            kind: PostKind::Promise,
            funding_mode: FundingMode::AllOrNothing,
            title: args.title,
            content_hash: args.content_hash,
            goal_amount: args.goal_amount,
            deadline_ts: args.deadline_ts,
            bond_amount: args.bond_amount,
            deliver_by_ts,
            review_secs: args.review_secs,
        },
    )?;

    transfer_to_vault(
        &ctx.accounts.creator,
        &ctx.accounts.creator_token,
        &ctx.accounts.vault,
        &ctx.accounts.mint,
        &ctx.accounts.token_program,
        args.bond_amount,
    )?;

    emit!(PostCreated {
        post: ctx.accounts.post.key(),
        creator: ctx.accounts.creator.key(),
        kind: PostKind::Promise,
        goal_amount: args.goal_amount,
        deadline_ts: args.deadline_ts,
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// Auction
// ---------------------------------------------------------------------------

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct CreateAuctionArgs {
    pub title: String,
    pub content_hash: [u8; 32],
    /// Contributions close at this time; the creator can finish the auction earlier.
    pub deadline_ts: i64,
    pub mode: AuctionMode,
    pub options: Vec<String>,
    pub allow_viewer_options: bool,
    pub min_contribution: u64,
    /// Smallest contribution that may introduce a new option (ignored unless viewers can add options).
    pub new_option_min: u64,
}

#[derive(Accounts)]
pub struct CreatorCreateAuction<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    #[account(
        mut,
        seeds = [PROFILE_SEED, creator.key().as_ref()],
        bump = profile.bump
    )]
    pub profile: Account<'info, Profile>,
    #[account(
        init,
        payer = creator,
        space = 8 + Post::INIT_SPACE,
        seeds = [POST_SEED, creator.key().as_ref(), &profile.post_count.to_le_bytes()],
        bump
    )]
    pub post: Box<Account<'info, Post>>,
    #[account(
        init,
        payer = creator,
        space = 8 + Auction::INIT_SPACE,
        seeds = [AUCTION_SEED, post.key().as_ref()],
        bump
    )]
    pub auction: Box<Account<'info, Auction>>,
    #[account(
        init,
        payer = creator,
        seeds = [VAULT_SEED, post.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = post,
        token::token_program = token_program
    )]
    pub vault: Account<'info, TokenAccount>,
    #[account(address = config.mint)]
    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_creator_create_auction(
    ctx: Context<CreatorCreateAuction>,
    args: CreateAuctionArgs,
) -> Result<()> {
    require!(!ctx.accounts.config.paused, VouchError::Paused);
    require!(args.min_contribution >= MIN_AMOUNT, VouchError::AmountTooSmall);
    require!(
        args.options.len() <= MAX_OPTIONS as usize,
        VouchError::TooManyOptions
    );
    require!(
        args.options.len() >= 2 || args.allow_viewer_options,
        VouchError::NotEnoughOptions
    );

    let now = Clock::get()?.unix_timestamp;
    init_post(
        &mut ctx.accounts.post,
        &mut ctx.accounts.profile,
        now,
        ctx.bumps.post,
        ctx.bumps.vault,
        NewPost {
            kind: PostKind::Auction,
            funding_mode: FundingMode::KeepWhatYouRaise,
            title: args.title,
            content_hash: args.content_hash,
            goal_amount: 0,
            deadline_ts: args.deadline_ts,
            bond_amount: 0,
            deliver_by_ts: 0,
            review_secs: 0,
        },
    )?;

    let auction = &mut ctx.accounts.auction;
    auction.post = ctx.accounts.post.key();
    auction.mode = args.mode;
    auction.allow_viewer_options = args.allow_viewer_options;
    auction.min_contribution = args.min_contribution;
    auction.new_option_min = args.new_option_min.max(args.min_contribution);
    auction.winner_index = NO_WINNER;
    auction.bump = ctx.bumps.auction;
    for label in args.options {
        push_option(auction, label)?;
    }

    emit!(PostCreated {
        post: ctx.accounts.post.key(),
        creator: ctx.accounts.creator.key(),
        kind: PostKind::Auction,
        goal_amount: 0,
        deadline_ts: args.deadline_ts,
    });
    Ok(())
}
