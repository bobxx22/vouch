//! Promise lifecycle after funding: proof, review, dispute.

use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::VouchError,
    events::{DisputeResolved, PromiseDisputed, ProofApproved, ProofSubmitted},
    instructions::shared::record_broken_promise,
    state::{Contribution, GlobalConfig, Post, PostKind, PostStatus, Profile},
};

// ---------------------------------------------------------------------------
// Submit proof
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct CreatorSubmitProof<'info> {
    pub creator: Signer<'info>,
    #[account(mut, has_one = creator @ VouchError::NotCreator)]
    pub post: Box<Account<'info, Post>>,
}

/// Records the SHA-256 of the proof file and opens the review window.
/// The file itself lives off-chain; anyone can hash it and compare.
pub fn handle_creator_submit_proof(
    ctx: Context<CreatorSubmitProof>,
    proof_hash: [u8; 32],
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let post_key = ctx.accounts.post.key();
    let post = &mut ctx.accounts.post;
    post.sync(now);

    require!(post.kind == PostKind::Promise, VouchError::WrongPostKind);
    // A creator may deliver early: as soon as the goal is reached, funding can be closed
    // by submitting the proof.
    let funded_early = post.status == PostStatus::Active && post.goal_reached();
    require!(
        post.status == PostStatus::Delivering || funded_early,
        VouchError::ProofNotExpected
    );

    post.proof_hash = proof_hash;
    post.proof_ts = now;
    post.review_deadline_ts = now
        .checked_add(post.review_secs)
        .ok_or(VouchError::MathOverflow)?;
    post.status = PostStatus::InReview;

    emit!(ProofSubmitted {
        post: post_key,
        proof_hash,
        review_deadline_ts: post.review_deadline_ts,
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// Approve
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct SupporterApproveProof<'info> {
    pub supporter: Signer<'info>,
    #[account(mut)]
    pub post: Box<Account<'info, Post>>,
    #[account(
        mut,
        seeds = [CONTRIBUTION_SEED, post.key().as_ref(), supporter.key().as_ref()],
        bump = contribution.bump
    )]
    pub contribution: Account<'info, Contribution>,
}

/// A supporter confirms the promise was kept. Votes are weighted by contribution.
pub fn handle_supporter_approve_proof(ctx: Context<SupporterApproveProof>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let post_key = ctx.accounts.post.key();
    let post = &mut ctx.accounts.post;
    let contribution = &mut ctx.accounts.contribution;
    post.sync(now);

    require!(post.status == PostStatus::InReview, VouchError::NotInReview);
    require!(contribution.amount > 0, VouchError::NotASupporter);
    require!(!contribution.approved, VouchError::AlreadyApproved);

    contribution.approved = true;
    post.approve_amount = post
        .approve_amount
        .checked_add(contribution.amount)
        .ok_or(VouchError::MathOverflow)?;
    // The vote may complete a unanimous approval or a majority whose waiting time is over.
    post.sync(now);

    emit!(ProofApproved {
        post: post_key,
        supporter: ctx.accounts.supporter.key(),
        approve_amount: post.approve_amount,
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// Dispute
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct SupporterDisputeProof<'info> {
    pub supporter: Signer<'info>,
    #[account(mut)]
    pub post: Box<Account<'info, Post>>,
    #[account(
        seeds = [CONTRIBUTION_SEED, post.key().as_ref(), supporter.key().as_ref()],
        bump = contribution.bump
    )]
    pub contribution: Account<'info, Contribution>,
}

/// Any supporter can freeze the payout while the proof is under review.
/// The arbiter then decides. `reason_hash` commits to the off-chain explanation.
pub fn handle_supporter_dispute_proof(
    ctx: Context<SupporterDisputeProof>,
    reason_hash: [u8; 32],
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let post_key = ctx.accounts.post.key();
    let post = &mut ctx.accounts.post;
    post.sync(now);

    require!(post.status == PostStatus::InReview, VouchError::NotInReview);
    require!(ctx.accounts.contribution.amount > 0, VouchError::NotASupporter);

    post.status = PostStatus::Disputed;
    post.disputed_by = ctx.accounts.supporter.key();
    post.dispute_ts = now;

    emit!(PromiseDisputed {
        post: post_key,
        supporter: ctx.accounts.supporter.key(),
        reason_hash,
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// Resolve
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct ArbiterResolveDispute<'info> {
    pub arbiter: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = arbiter @ VouchError::NotArbiter
    )]
    pub config: Account<'info, GlobalConfig>,
    #[account(mut)]
    pub post: Box<Account<'info, Post>>,
    #[account(
        mut,
        seeds = [PROFILE_SEED, post.creator.as_ref()],
        bump = creator_profile.bump
    )]
    pub creator_profile: Account<'info, Profile>,
}

/// The arbiter rules on a disputed promise. If the creator loses, supporters are refunded
/// and share the bond.
pub fn handle_arbiter_resolve_dispute(
    ctx: Context<ArbiterResolveDispute>,
    creator_wins: bool,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let post_key = ctx.accounts.post.key();
    let post = &mut ctx.accounts.post;
    post.sync(now);

    require!(post.status == PostStatus::Disputed, VouchError::NotDisputed);

    if creator_wins {
        post.status = PostStatus::Succeeded;
    } else {
        post.bond_slashed = true;
        post.status = PostStatus::Failed;
    }
    record_broken_promise(post, &mut ctx.accounts.creator_profile);

    emit!(DisputeResolved {
        post: post_key,
        creator_wins,
    });
    Ok(())
}
