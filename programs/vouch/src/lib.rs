//! Vouch: escrowed asks, bonded promises, VRF wheel auctions and on-chain supporter stats.
//!
//! Instruction names read `who_does_what`: `creator_*` needs the post's creator, `supporter_*`
//! a contributing wallet, `arbiter_*` the dispute arbiter, `admin_*` the config admin,
//! `public_*` is permissionless and `vrf_*` can only be called by the VRF program.

pub mod constants;
pub mod error;
pub mod events;
pub mod instructions;
pub mod state;
pub mod wheel;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("BtDABTrFMY6h2XjnbdcLVLfmTBM9CrCs8Hw6T6L4iCtk");

#[program]
pub mod vouch {
    use super::*;

    // -- admin ---------------------------------------------------------------

    /// One-time setup by the program's upgrade authority.
    pub fn admin_initialize_config(
        ctx: Context<AdminInitializeConfig>,
        args: InitializeConfigArgs,
    ) -> Result<()> {
        instructions::admin::handle_admin_initialize_config(ctx, args)
    }

    pub fn admin_update_config(ctx: Context<AdminUpdateConfig>, args: UpdateConfigArgs) -> Result<()> {
        instructions::admin::handle_admin_update_config(ctx, args)
    }

    // -- faucet --------------------------------------------------------------

    /// Mints test tokens to `recipient` (devnet only: requires the config PDA to be mint authority).
    pub fn public_claim_faucet(ctx: Context<PublicClaimFaucet>) -> Result<()> {
        instructions::faucet::handle_public_claim_faucet(ctx)
    }

    // -- profile -------------------------------------------------------------

    /// Creates the caller's profile and reserves a unique username.
    pub fn user_create_profile(ctx: Context<UserCreateProfile>, username: String) -> Result<()> {
        instructions::profile::handle_user_create_profile(ctx, username)
    }

    // -- posts ---------------------------------------------------------------

    pub fn creator_create_ask(ctx: Context<CreatorCreateAsk>, args: CreateAskArgs) -> Result<()> {
        instructions::create::handle_creator_create_ask(ctx, args)
    }

    /// Creates a promise and locks the creator's bond in the vault.
    pub fn creator_create_promise(
        ctx: Context<CreatorCreatePromise>,
        args: CreatePromiseArgs,
    ) -> Result<()> {
        instructions::create::handle_creator_create_promise(ctx, args)
    }

    pub fn creator_create_auction(
        ctx: Context<CreatorCreateAuction>,
        args: CreateAuctionArgs,
    ) -> Result<()> {
        instructions::create::handle_creator_create_auction(ctx, args)
    }

    /// Contributes to a post's escrow. Auctions also need the option being backed.
    pub fn supporter_contribute(
        ctx: Context<SupporterContribute>,
        amount: u64,
        option_index: Option<u8>,
        new_option_label: Option<String>,
    ) -> Result<()> {
        instructions::contribute::handle_supporter_contribute(ctx, amount, option_index, new_option_label)
    }

    /// Pays the creator what the post's current state entitles them to.
    pub fn creator_claim(ctx: Context<CreatorClaim>) -> Result<()> {
        instructions::settle::handle_creator_claim(ctx)
    }

    /// Refunds one supporter of a failed or cancelled post. Anyone can send it.
    pub fn public_refund_supporter(ctx: Context<PublicRefundSupporter>) -> Result<()> {
        instructions::settle::handle_public_refund_supporter(ctx)
    }

    pub fn creator_cancel_post(ctx: Context<CreatorCancelPost>) -> Result<()> {
        instructions::settle::handle_creator_cancel_post(ctx)
    }

    /// Writes due time-based status transitions to the account.
    pub fn public_sync_post(ctx: Context<PublicSyncPost>) -> Result<()> {
        instructions::settle::handle_public_sync_post(ctx)
    }

    // -- promise -------------------------------------------------------------

    pub fn creator_submit_proof(ctx: Context<CreatorSubmitProof>, proof_hash: [u8; 32]) -> Result<()> {
        instructions::promise::handle_creator_submit_proof(ctx, proof_hash)
    }

    pub fn supporter_approve_proof(ctx: Context<SupporterApproveProof>) -> Result<()> {
        instructions::promise::handle_supporter_approve_proof(ctx)
    }

    pub fn supporter_dispute_proof(
        ctx: Context<SupporterDisputeProof>,
        reason_hash: [u8; 32],
    ) -> Result<()> {
        instructions::promise::handle_supporter_dispute_proof(ctx, reason_hash)
    }

    pub fn arbiter_resolve_dispute(ctx: Context<ArbiterResolveDispute>, creator_wins: bool) -> Result<()> {
        instructions::promise::handle_arbiter_resolve_dispute(ctx, creator_wins)
    }

    // -- auction -------------------------------------------------------------

    pub fn creator_add_option(ctx: Context<CreatorAddOption>, label: String) -> Result<()> {
        instructions::auction::handle_creator_add_option(ctx, label)
    }

    /// Freezes the auction and requests verifiable randomness for the wheel.
    pub fn creator_spin_wheel(ctx: Context<CreatorSpinWheel>) -> Result<()> {
        instructions::auction::handle_creator_spin_wheel(ctx)
    }

    /// Oracle callback: only the VRF program can call it, with proven randomness.
    pub fn vrf_settle_auction(ctx: Context<VrfSettleAuction>, randomness: [u8; 32]) -> Result<()> {
        instructions::auction::handle_vrf_settle_auction(ctx, randomness)
    }

    /// Finishes an auction that needs no randomness.
    pub fn creator_settle_auction(ctx: Context<CreatorSettleAuction>) -> Result<()> {
        instructions::auction::handle_creator_settle_auction(ctx)
    }

    // -- tips ----------------------------------------------------------------

    pub fn supporter_tip_creator(ctx: Context<SupporterTipCreator>, amount: u64) -> Result<()> {
        instructions::tip::handle_supporter_tip_creator(ctx, amount)
    }
}
