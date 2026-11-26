//! Auction lifecycle: options, the VRF-backed wheel, settlement.

use anchor_lang::{prelude::*, Discriminator};
use ephemeral_vrf_sdk::{
    anchor::vrf,
    consts::{program_identity_pubkey, scoped_vrf_identity_const, DEFAULT_QUEUE},
    instructions::{create_request_randomness_ix_const, RequestRandomnessParams},
    types::SerializableAccountMeta,
};
use solana_sha256_hasher::hashv;

use crate::{
    constants::*,
    error::VouchError,
    events::{AuctionSettled, SpinRequested},
    instructions::shared::push_option,
    state::{Auction, AuctionMode, Post, PostKind, PostStatus},
    wheel::{self, WheelOutcome},
};

/// PDA `["identity"]` of this program. It signs randomness requests, which is how the VRF
/// program knows a request really comes from here.
const PROGRAM_IDENTITY: Pubkey = program_identity_pubkey(&crate::ID);

/// PDA `["identity", this program]` of the VRF program. The oracle's fulfilment makes the VRF
/// program sign the callback with it, after verifying the randomness proof on-chain.
/// Derived at compile time: deriving it per call would cost far more compute than the callback.
const VRF_IDENTITY: Pubkey = Pubkey::new_from_array(scoped_vrf_identity_const(&crate::ID).0);

const SLOT_HASHES_ID: Pubkey = pubkey!("SysvarS1otHashes111111111111111111111111111");

// ---------------------------------------------------------------------------
// Add option (creator)
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct CreatorAddOption<'info> {
    pub creator: Signer<'info>,
    #[account(mut, has_one = creator @ VouchError::NotCreator)]
    pub post: Box<Account<'info, Post>>,
    #[account(
        mut,
        seeds = [AUCTION_SEED, post.key().as_ref()],
        bump = auction.bump
    )]
    pub auction: Box<Account<'info, Auction>>,
}

pub fn handle_creator_add_option(ctx: Context<CreatorAddOption>, label: String) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let post = &mut ctx.accounts.post;
    post.sync(now);
    require!(
        post.status == PostStatus::Active && now < post.deadline_ts,
        VouchError::PostNotActive
    );
    push_option(&mut ctx.accounts.auction, label)
}

// ---------------------------------------------------------------------------
// Spin: request randomness
// ---------------------------------------------------------------------------

/// `#[vrf]` adds the accounts the VRF program needs: this program's identity PDA,
/// the VRF program, the SlotHashes sysvar and the system program.
#[vrf]
#[derive(Accounts)]
pub struct CreatorSpinWheel<'info> {
    /// Pays the oracle fee.
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(mut, has_one = creator @ VouchError::NotCreator)]
    pub post: Box<Account<'info, Post>>,
    #[account(
        seeds = [AUCTION_SEED, post.key().as_ref()],
        bump = auction.bump
    )]
    pub auction: Box<Account<'info, Auction>>,
    /// CHECK: the oracle queue of the VRF program; pinned to the default queue by address.
    #[account(mut, address = DEFAULT_QUEUE)]
    pub oracle_queue: UncheckedAccount<'info>,
    /// CHECK: SlotHashes sysvar, read by the VRF program to salt the request.
    #[account(address = SLOT_HASHES_ID)]
    pub slot_hashes: UncheckedAccount<'info>,
}

/// Freezes the auction and asks the VRF oracle for randomness.
///
/// The oracle answers by calling `vrf_settle_auction` in a later slot. Between the request and
/// the answer nothing about the auction can change, so the creator cannot react to the result.
pub fn handle_creator_spin_wheel(ctx: Context<CreatorSpinWheel>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let post_key = ctx.accounts.post.key();
    let auction_key = ctx.accounts.auction.key();

    let caller_seed = {
        let post = &mut ctx.accounts.post;
        post.sync(now);

        require!(post.kind == PostKind::Auction, VouchError::WrongPostKind);
        match post.status {
            // The first request starts the clock that opens refunds if no answer ever comes.
            // Asking again never restarts it, so a silent oracle cannot be used to keep the
            // escrow closed.
            PostStatus::Active => post.spin_requested_ts = now,
            // The previous request expired on the oracle queue without an answer.
            // (`max` covers auctions that started spinning before `last_spin_ts` existed.)
            PostStatus::Spinning => require!(
                now >= post
                    .last_spin_ts
                    .max(post.spin_requested_ts)
                    .saturating_add(SPIN_RETRY_SECS),
                VouchError::SpinInProgress
            ),
            _ => return err!(VouchError::InvalidPostStatus),
        }

        let auction = &ctx.accounts.auction;
        require!(auction.mode != AuctionMode::TopWins, VouchError::WheelNotUsed);
        require!(
            wheel::backed_options(&auction.amounts()) >= 2,
            VouchError::NotEnoughBackedOptions
        );

        post.status = PostStatus::Spinning;
        post.last_spin_ts = now;

        hashv(&[
            post_key.as_ref(),
            &now.to_le_bytes(),
            &post.raised_amount.to_le_bytes(),
        ])
        .to_bytes()
    };

    let request = create_request_randomness_ix_const(
        RequestRandomnessParams {
            payer: ctx.accounts.creator.key(),
            oracle_queue: ctx.accounts.oracle_queue.key(),
            callback_program_id: crate::ID,
            callback_discriminator: crate::instruction::VrfSettleAuction::DISCRIMINATOR.to_vec(),
            // Accounts the oracle must pass to the callback, in order.
            accounts_metas: Some(vec![
                SerializableAccountMeta {
                    pubkey: post_key,
                    is_signer: false,
                    is_writable: true,
                },
                SerializableAccountMeta {
                    pubkey: auction_key,
                    is_signer: false,
                    is_writable: true,
                },
            ]),
            caller_seed,
            callback_args: None,
        },
        PROGRAM_IDENTITY,
    );
    ctx.accounts
        .invoke_signed_vrf(&ctx.accounts.creator.to_account_info(), &request)?;

    emit!(SpinRequested {
        post: post_key,
        caller_seed,
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// Spin: oracle callback
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct VrfSettleAuction<'info> {
    /// A signer only the VRF program can produce, and only after it verified the oracle's
    /// proof on-chain. This is the whole access control of the callback.
    #[account(address = VRF_IDENTITY)]
    pub vrf_program_identity: Signer<'info>,
    #[account(mut)]
    pub post: Box<Account<'info, Post>>,
    #[account(
        mut,
        seeds = [AUCTION_SEED, post.key().as_ref()],
        bump = auction.bump
    )]
    pub auction: Box<Account<'info, Auction>>,
}

/// Called by the VRF program with verified randomness. Derives the whole result on-chain.
pub fn handle_vrf_settle_auction(ctx: Context<VrfSettleAuction>, randomness: [u8; 32]) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let post_key = ctx.accounts.post.key();
    let post = &mut ctx.accounts.post;
    let auction = &mut ctx.accounts.auction;

    // An answer that arrives after the grace period finds the auction already refundable.
    post.sync(now);
    require!(
        post.kind == PostKind::Auction && post.status == PostStatus::Spinning,
        VouchError::NotSpinning
    );

    let amounts = auction.amounts();
    let outcome = match auction.mode {
        AuctionMode::WheelElimination => wheel::settle_elimination(&amounts, &randomness),
        AuctionMode::WheelInstant => wheel::settle_instant(&amounts, &randomness),
        AuctionMode::TopWins => wheel::settle_top(&amounts),
    };
    apply_outcome(post, auction, post_key, randomness, outcome, now);
    Ok(())
}

// ---------------------------------------------------------------------------
// Settle without the wheel
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct CreatorSettleAuction<'info> {
    pub creator: Signer<'info>,
    #[account(mut, has_one = creator @ VouchError::NotCreator)]
    pub post: Box<Account<'info, Post>>,
    #[account(
        mut,
        seeds = [AUCTION_SEED, post.key().as_ref()],
        bump = auction.bump
    )]
    pub auction: Box<Account<'info, Auction>>,
}

/// Finishes an auction that needs no randomness: `TopWins`, or a wheel auction where only
/// one option got any backing.
pub fn handle_creator_settle_auction(ctx: Context<CreatorSettleAuction>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let post_key = ctx.accounts.post.key();
    let post = &mut ctx.accounts.post;
    let auction = &mut ctx.accounts.auction;
    post.sync(now);

    require!(post.kind == PostKind::Auction, VouchError::WrongPostKind);
    require!(post.status == PostStatus::Active, VouchError::InvalidPostStatus);

    let amounts = auction.amounts();
    let backed = wheel::backed_options(&amounts);
    require!(backed >= 1, VouchError::NotEnoughBackedOptions);
    require!(
        auction.mode == AuctionMode::TopWins || backed == 1,
        VouchError::WheelRequired
    );

    let outcome = wheel::settle_top(&amounts);
    apply_outcome(post, auction, post_key, [0u8; 32], outcome, now);
    Ok(())
}

fn apply_outcome(
    post: &mut Post,
    auction: &mut Auction,
    post_key: Pubkey,
    randomness: [u8; 32],
    outcome: WheelOutcome,
    now: i64,
) {
    auction.randomness = randomness;
    auction.elimination_order = outcome.elimination_order.clone();
    auction.winner_index = outcome.winner_index;
    auction.settled_ts = now;
    post.status = PostStatus::Succeeded;

    emit!(AuctionSettled {
        post: post_key,
        randomness,
        elimination_order: outcome.elimination_order,
        winner_index: outcome.winner_index,
    });
}
