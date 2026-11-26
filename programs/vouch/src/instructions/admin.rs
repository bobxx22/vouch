use anchor_lang::{prelude::*, solana_program::bpf_loader_upgradeable};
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
    /// CHECK: this program's ProgramData account (PDA of the upgradeable loader, owned by it).
    /// The handler reads the upgrade authority from it: only that key may create the config,
    /// so nobody can front-run the deployer.
    #[account(
        seeds = [crate::ID.as_ref()],
        bump,
        seeds::program = bpf_loader_upgradeable::ID,
        owner = bpf_loader_upgradeable::ID @ VouchError::NotUpgradeAuthority
    )]
    pub program_data: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

/// Reads the upgrade authority out of a ProgramData account.
///
/// Layout: `u32` variant (3 = ProgramData), `u64` slot, `Option<Pubkey>` authority.
/// Parsed by hand to keep a generic deserializer out of the binary.
fn upgrade_authority(program_data: &[u8]) -> Option<Pubkey> {
    const VARIANT_PROGRAM_DATA: [u8; 4] = [3, 0, 0, 0];
    if program_data.len() < 45 || program_data[..4] != VARIANT_PROGRAM_DATA || program_data[12] != 1 {
        return None;
    }
    let mut key = [0u8; 32];
    key.copy_from_slice(&program_data[13..45]);
    Some(Pubkey::new_from_array(key))
}

pub fn handle_admin_initialize_config(
    ctx: Context<AdminInitializeConfig>,
    args: InitializeConfigArgs,
) -> Result<()> {
    require!(args.faucet_cooldown_secs >= 0, VouchError::FaucetCooldown);
    {
        let program_data = ctx.accounts.program_data.try_borrow_data()?;
        require!(
            upgrade_authority(&program_data) == Some(ctx.accounts.admin.key()),
            VouchError::NotUpgradeAuthority
        );
    }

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
