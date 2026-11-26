use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::VouchError,
    events::ProfileCreated,
    state::{is_valid_username, Profile, UsernameRecord},
};

/// Creates the caller's profile and reserves the username in one step.
/// `init` on the username record is what makes usernames unique.
#[derive(Accounts)]
#[instruction(username: String)]
pub struct UserCreateProfile<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Profile::INIT_SPACE,
        seeds = [PROFILE_SEED, authority.key().as_ref()],
        bump
    )]
    pub profile: Account<'info, Profile>,
    #[account(
        init,
        payer = authority,
        space = 8 + UsernameRecord::INIT_SPACE,
        seeds = [USERNAME_SEED, username.as_bytes()],
        bump
    )]
    pub username_record: Account<'info, UsernameRecord>,
    pub system_program: Program<'info, System>,
}

pub fn handle_user_create_profile(ctx: Context<UserCreateProfile>, username: String) -> Result<()> {
    require!(is_valid_username(&username), VouchError::InvalidUsername);

    let profile = &mut ctx.accounts.profile;
    profile.authority = ctx.accounts.authority.key();
    profile.created_ts = Clock::get()?.unix_timestamp;
    profile.bump = ctx.bumps.profile;
    profile.username = username.clone();

    let record = &mut ctx.accounts.username_record;
    record.authority = ctx.accounts.authority.key();
    record.bump = ctx.bumps.username_record;

    emit!(ProfileCreated {
        authority: profile.authority,
        username,
    });
    Ok(())
}
