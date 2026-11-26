use anchor_lang::prelude::*;
use anchor_spl::token::Mint;

use crate::{constants::*, error::VouchError, state::GlobalConfig};

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct InitializeConfigArgs {
    pub arbiter: Pubkey,
    pub faucet_amount: u64,
    pub faucet_cooldown_secs: i64,
}

#[derive(Accounts)]
pub struct AdminInitializeConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        init,
        payer = admin,
        space = 8 + GlobalConfig::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump
    )]
    pub config: Account<'info, GlobalConfig>,
    /// The token every post is denominated in.
    pub mint: Account<'info, Mint>,
    /// Only the upgrade authority may create the config, so nobody can front-run the deployer.
    #[account(
        constraint = program.programdata_address()? == Some(program_data.key()) @ VouchError::NotUpgradeAuthority
    )]
    pub program: Program<'info, crate::program::Vouch>,
    #[account(
        constraint = program_data.upgrade_authority_address == Some(admin.key()) @ VouchError::NotUpgradeAuthority
    )]
    pub program_data: Account<'info, ProgramData>,
    pub system_program: Program<'info, System>,
}

pub fn handle_admin_initialize_config(
    ctx: Context<AdminInitializeConfig>,
    args: InitializeConfigArgs,
) -> Result<()> {
    require!(args.faucet_cooldown_secs >= 0, VouchError::FaucetCooldown);

    let config = &mut ctx.accounts.config;
    config.admin = ctx.accounts.admin.key();
    config.arbiter = args.arbiter;
    config.mint = ctx.accounts.mint.key();
    config.paused = false;
    config.faucet_amount = args.faucet_amount;
    config.faucet_cooldown_secs = args.faucet_cooldown_secs;
    config.bump = ctx.bumps.config;
    Ok(())
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct UpdateConfigArgs {
    pub admin: Option<Pubkey>,
    pub arbiter: Option<Pubkey>,
    pub paused: Option<bool>,
    pub faucet_amount: Option<u64>,
    pub faucet_cooldown_secs: Option<i64>,
}

#[derive(Accounts)]
pub struct AdminUpdateConfig<'info> {
    pub admin: Signer<'info>,
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ VouchError::NotAdmin
    )]
    pub config: Account<'info, GlobalConfig>,
}

pub fn handle_admin_update_config(
    ctx: Context<AdminUpdateConfig>,
    args: UpdateConfigArgs,
) -> Result<()> {
    let config = &mut ctx.accounts.config;
    if let Some(admin) = args.admin {
        config.admin = admin;
    }
    if let Some(arbiter) = args.arbiter {
        config.arbiter = arbiter;
    }
    if let Some(paused) = args.paused {
        config.paused = paused;
    }
    if let Some(faucet_amount) = args.faucet_amount {
        config.faucet_amount = faucet_amount;
    }
    if let Some(faucet_cooldown_secs) = args.faucet_cooldown_secs {
        require!(faucet_cooldown_secs >= 0, VouchError::FaucetCooldown);
        config.faucet_cooldown_secs = faucet_cooldown_secs;
    }
    Ok(())
}
