//! Helpers shared by several instructions.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::{
    constants::*,
    error::VouchError,
    state::{Auction, AuctionOption, FundingMode, Post, PostKind, PostStatus, Profile},
};

/// Moves tokens out of a post's vault. The post PDA signs as the vault authority.
pub fn transfer_from_vault<'info>(
    post: &Account<'info, Post>,
    vault: &Account<'info, TokenAccount>,
    destination: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    token_program: &Program<'info, Token>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let id_bytes = post.id.to_le_bytes();
    let bump = [post.bump];
    let signer_seeds: &[&[u8]] = &[POST_SEED, post.creator.as_ref(), &id_bytes, &bump];
    token::transfer_checked(
        CpiContext::new_with_signer(
            token_program.key(),
            TransferChecked {
                from: vault.to_account_info(),
                mint: mint.to_account_info(),
                to: destination.to_account_info(),
                authority: post.to_account_info(),
            },
            &[signer_seeds],
        ),
        amount,
        mint.decimals,
    )
}

/// Moves tokens from a user's token account into a vault. The user signs.
pub fn transfer_to_vault<'info>(
    owner: &Signer<'info>,
    source: &Account<'info, TokenAccount>,
    vault: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    token_program: &Program<'info, Token>,
    amount: u64,
) -> Result<()> {
    token::transfer_checked(
        CpiContext::new(
            token_program.key(),
            TransferChecked {
                from: source.to_account_info(),
                mint: mint.to_account_info(),
                to: vault.to_account_info(),
                authority: owner.to_account_info(),
            },
        ),
        amount,
        mint.decimals,
    )
}

/// Writes a broken promise into the creator's reputation, exactly once per post.
pub fn record_broken_promise(post: &mut Post, profile: &mut Profile) {
    if post.kind == PostKind::Promise
        && post.status == PostStatus::Failed
        && post.bond_slashed
        && !post.outcome_recorded
    {
        profile.promises_broken = profile.promises_broken.saturating_add(1);
        post.outcome_recorded = true;
    }
}

pub fn validate_title(title: &str) -> Result<()> {
    require!(
        !title.trim().is_empty() && title.len() <= MAX_TITLE_LEN as usize,
        VouchError::InvalidTitle
    );
    Ok(())
}

pub fn validate_deadline(now: i64, deadline_ts: i64) -> Result<()> {
    let duration = deadline_ts.checked_sub(now).ok_or(VouchError::MathOverflow)?;
    require!(
        (MIN_DURATION_SECS..=MAX_DURATION_SECS).contains(&duration),
        VouchError::InvalidDeadline
    );
    Ok(())
}

/// Appends an option after validating its label.
pub fn push_option(auction: &mut Auction, label: String) -> Result<()> {
    require!(
        auction.options.len() < MAX_OPTIONS as usize,
        VouchError::TooManyOptions
    );
    require!(
        !label.trim().is_empty() && label.len() <= MAX_OPTION_LABEL_LEN as usize,
        VouchError::InvalidOptionLabel
    );
    require!(
        auction.options.iter().all(|option| option.label != label),
        VouchError::DuplicateOption
    );
    auction.options.push(AuctionOption {
        amount: 0,
        backers: 0,
        label,
    });
    Ok(())
}

/// Fields that differ between the three kinds of post at creation time.
pub struct NewPost {
    pub kind: PostKind,
    pub funding_mode: FundingMode,
    pub title: String,
    pub content_hash: [u8; 32],
    pub goal_amount: u64,
    pub deadline_ts: i64,
    pub bond_amount: u64,
    pub deliver_by_ts: i64,
    pub review_secs: i64,
}

/// Fills a freshly created post account and advances the creator's post counter.
pub fn init_post(
    post: &mut Post,
    profile: &mut Profile,
    now: i64,
    bump: u8,
    vault_bump: u8,
    new: NewPost,
) -> Result<()> {
    validate_title(&new.title)?;
    validate_deadline(now, new.deadline_ts)?;

    post.creator = profile.authority;
    post.id = profile.post_count;
    post.kind = new.kind;
    post.status = PostStatus::Active;
    post.funding_mode = new.funding_mode;
    post.bump = bump;
    post.vault_bump = vault_bump;
    post.goal_amount = new.goal_amount;
    post.created_ts = now;
    post.deadline_ts = new.deadline_ts;
    post.content_hash = new.content_hash;
    post.bond_amount = new.bond_amount;
    post.deliver_by_ts = new.deliver_by_ts;
    post.review_secs = new.review_secs;
    post.title = new.title;

    profile.post_count = profile
        .post_count
        .checked_add(1)
        .ok_or(VouchError::MathOverflow)?;
    Ok(())
}
