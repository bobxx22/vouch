//! Config, faucet, profiles, asks and tips.

mod common;

use {
    common::*,
    solana_keypair::Keypair,
    solana_signer::Signer,
    vouch::{
        error::VouchError,
        instructions::UpdateConfigArgs,
        state::{FundingMode, PostKind, PostStatus},
    },
};

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

#[test]
fn only_the_upgrade_authority_can_initialize_the_config() {
    let mut env = Env::without_config();

    let stranger = Keypair::new();
    env.svm.airdrop(&stranger.pubkey(), 10_000_000_000).unwrap();
    assert_error(env.init_config(&stranger), VouchError::NotUpgradeAuthority);

    let admin = env.admin.insecure_clone();
    ok(env.init_config(&admin));
    let config = env.config();
    assert_eq!(config.admin, admin.pubkey());
    assert_eq!(config.arbiter, env.arbiter.pubkey());
    assert_eq!(config.mint, env.mint);
    assert_eq!(config.faucet_amount, FAUCET_AMOUNT);
    assert!(!config.paused);

    // The config PDA already exists, so a second init fails inside the system program.
    assert_fails(env.init_config(&admin));
}

#[test]
fn only_the_admin_can_update_the_config() {
    let mut env = Env::new();
    let stranger = Keypair::new();
    env.svm.airdrop(&stranger.pubkey(), 10_000_000_000).unwrap();

    let pause = || UpdateConfigArgs {
        admin: None,
        arbiter: None,
        paused: Some(true),
        faucet_amount: None,
        faucet_cooldown_secs: None,
    };
    assert_error(env.update_config(&stranger, pause()), VouchError::NotAdmin);

    let admin = env.admin.insecure_clone();
    ok(env.update_config(&admin, pause()));
    assert!(env.config().paused);
}

#[test]
fn pause_blocks_new_money_in_but_never_money_out() {
    let mut env = Env::new();
    let creator = env.creator("alice", 0);
    let supporter = env.user(100 * USDC);
    let post = env.create_ask(&creator, 50 * USDC, DAY, FundingMode::AllOrNothing);
    ok(env.contribute(&supporter, &post, 10 * USDC));

    let admin = env.admin.insecure_clone();
    ok(env.update_config(
        &admin,
        UpdateConfigArgs {
            admin: None,
            arbiter: None,
            paused: Some(true),
            faucet_amount: None,
            faucet_cooldown_secs: None,
        },
    ));

    assert_error(env.contribute(&supporter, &post, 10 * USDC), VouchError::Paused);
    assert_error(env.tip(&supporter, &creator, USDC), VouchError::Paused);
    let (_, result) = env.try_create_ask(&creator, USDC, DAY, FundingMode::AllOrNothing, "second");
    assert_error(result, VouchError::Paused);

    // Supporters can still leave: the ask misses its goal and the refund goes through.
    env.advance(DAY + 1);
    ok(env.refund(&supporter, &post));
    assert_eq!(env.token_balance(&supporter.token), 100 * USDC);
}

// ---------------------------------------------------------------------------
// Faucet
// ---------------------------------------------------------------------------

#[test]
fn faucet_mints_and_enforces_the_cooldown() {
    let mut env = Env::new();
    let user = env.user(0);
    let sponsor = env.admin.insecure_clone();

    // Anyone can pay for someone else's claim.
    ok(env.claim_faucet(&sponsor, &user.key(), &user.token));
    assert_eq!(env.token_balance(&user.token), FAUCET_AMOUNT);

    assert_error(
        env.claim_faucet(&sponsor, &user.key(), &user.token),
        VouchError::FaucetCooldown,
    );
    env.advance(FAUCET_COOLDOWN - 2);
    assert_error(
        env.claim_faucet(&user.keypair.insecure_clone(), &user.key(), &user.token),
        VouchError::FaucetCooldown,
    );
    env.advance(2);
    ok(env.claim_faucet(&user.keypair.insecure_clone(), &user.key(), &user.token));
    assert_eq!(env.token_balance(&user.token), 2 * FAUCET_AMOUNT);
}

#[test]
fn faucet_only_pays_into_the_recipients_own_token_account() {
    let mut env = Env::new();
    let user = env.user(0);
    let thief = env.user(0);
    // Claiming "for" user but pointing at the thief's token account is rejected by the
    // token-account constraint.
    assert_fails(env.claim_faucet(&thief.keypair.insecure_clone(), &user.key(), &thief.token));
    assert_eq!(env.token_balance(&thief.token), 0);
}

#[test]
fn faucet_can_be_disabled() {
    let mut env = Env::new();
    let admin = env.admin.insecure_clone();
    ok(env.update_config(
        &admin,
        UpdateConfigArgs {
            admin: None,
            arbiter: None,
            paused: None,
            faucet_amount: Some(0),
            faucet_cooldown_secs: None,
        },
    ));
    let user = env.user(0);
    assert_error(
        env.claim_faucet(&admin, &user.key(), &user.token),
        VouchError::FaucetDisabled,
    );
}

// ---------------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------------

#[test]
fn usernames_are_validated_and_unique() {
    let mut env = Env::new();
    let alice = env.user(0);
    let bob = env.user(0);

    assert_error(env.create_profile(&alice, "Al"), VouchError::InvalidUsername);
    assert_error(env.create_profile(&alice, "Alice"), VouchError::InvalidUsername);
    assert_error(env.create_profile(&alice, "al ice"), VouchError::InvalidUsername);

    ok(env.create_profile(&alice, "alice"));
    let profile = env.profile(&alice.key());
    assert_eq!(profile.username, "alice");
    assert_eq!(profile.authority, alice.key());
    assert_eq!(profile.post_count, 0);
    assert_eq!(profile.created_ts, T0);

    // Taken name, and a second profile for the same wallet.
    assert_fails(env.create_profile(&bob, "alice"));
    assert_fails(env.create_profile(&alice, "alice2"));

    ok(env.create_profile(&bob, "bob_01"));
}

// ---------------------------------------------------------------------------
// Asks
// ---------------------------------------------------------------------------

#[test]
fn ask_creation_validates_its_input() {
    let mut env = Env::new();
    let creator = env.creator("alice", 0);

    let (_, result) = env.try_create_ask(&creator, 0, DAY, FundingMode::AllOrNothing, "t");
    assert_error(result, VouchError::InvalidGoal);
    let (_, result) = env.try_create_ask(&creator, USDC, 10, FundingMode::AllOrNothing, "t");
    assert_error(result, VouchError::InvalidDeadline);
    let (_, result) = env.try_create_ask(&creator, USDC, 181 * DAY, FundingMode::AllOrNothing, "t");
    assert_error(result, VouchError::InvalidDeadline);
    let (_, result) = env.try_create_ask(&creator, USDC, DAY, FundingMode::AllOrNothing, "  ");
    assert_error(result, VouchError::InvalidTitle);
    let long_title = "x".repeat(81);
    let (_, result) = env.try_create_ask(&creator, USDC, DAY, FundingMode::AllOrNothing, &long_title);
    assert_error(result, VouchError::InvalidTitle);

    // A wallet without a profile cannot post.
    let nobody = env.user(0);
    let post = post_pda(&nobody.key(), 0);
    assert!(!env.exists(&post));

    let first = env.create_ask(&creator, 20 * USDC, DAY, FundingMode::KeepWhatYouRaise);
    let second = env.create_ask(&creator, 30 * USDC, DAY, FundingMode::AllOrNothing);
    assert_ne!(first, second);
    assert_eq!(env.profile(&creator.key()).post_count, 2);

    let post = env.post(&second);
    assert_eq!(post.id, 1);
    assert_eq!(post.kind, PostKind::Ask);
    assert_eq!(post.status, PostStatus::Active);
    assert_eq!(post.funding_mode, FundingMode::AllOrNothing);
    assert_eq!(post.goal_amount, 30 * USDC);
    assert_eq!(post.deadline_ts, T0 + DAY);
    assert_eq!(post.title, "Help me out");
    assert_eq!(env.token_balance(&vault_pda(&second)), 0);
}

#[test]
fn keep_what_you_raise_ask_pays_out_at_any_time() {
    let mut env = Env::new();
    let creator = env.creator("alice", 0);
    let ann = env.user(100 * USDC);
    let ben = env.user(100 * USDC);
    let post = env.create_ask(&creator, 500 * USDC, DAY, FundingMode::KeepWhatYouRaise);

    // Nothing raised yet.
    assert_error(env.claim(&creator, &post), VouchError::NothingToClaim);

    assert_error(env.contribute(&ann, &post, 5_000), VouchError::AmountTooSmall);
    assert_error(env.contribute(&creator, &post, USDC), VouchError::SelfContribution);

    ok(env.contribute(&ann, &post, 10 * USDC));
    ok(env.contribute(&ann, &post, 5 * USDC));
    ok(env.contribute(&ben, &post, 20 * USDC));

    let state = env.post(&post);
    assert_eq!(state.raised_amount, 35 * USDC);
    assert_eq!(state.supporter_count, 2, "two contributions of one wallet count once");
    assert_eq!(env.contribution(&post, &ann.key()).amount, 15 * USDC);
    assert_eq!(env.token_balance(&vault_pda(&post)), 35 * USDC);

    let stats = env.supporter_stats(&creator.key(), &ann.key());
    assert_eq!(stats.total_amount, 15 * USDC);
    assert_eq!(stats.tx_count, 2);
    assert_eq!(stats.creator, creator.key());
    assert_eq!(stats.supporter, ann.key());

    // Only the creator can claim.
    assert_fails(env.claim(&ann, &post));

    // Partial claim while the ask is still open.
    ok(env.claim(&creator, &post));
    assert_eq!(env.token_balance(&creator.token), 35 * USDC);
    assert_eq!(env.post(&post).status, PostStatus::Active);
    assert_error(env.claim(&creator, &post), VouchError::NothingToClaim);
    // Once money was paid out the ask can no longer be cancelled.
    assert_error(env.cancel(&creator, &post), VouchError::CannotCancel);

    ok(env.contribute(&ben, &post, 7 * USDC));

    env.advance(DAY);
    assert_error(env.contribute(&ben, &post, USDC), VouchError::PostNotActive);
    // Keep-what-you-raise never refunds.
    assert_error(env.refund(&ben, &post), VouchError::RefundNotAvailable);

    ok(env.claim(&creator, &post));
    assert_eq!(env.token_balance(&creator.token), 42 * USDC);
    assert_eq!(env.token_balance(&vault_pda(&post)), 0);

    let state = env.post(&post);
    assert_eq!(state.status, PostStatus::Paid);
    assert_eq!(state.claimed_amount, 42 * USDC);

    let profile = env.profile(&creator.key());
    assert_eq!(profile.asks_funded, 1, "one ask, even though it was claimed twice");
    assert_eq!(profile.total_received, 42 * USDC);

    assert_error(env.claim(&creator, &post), VouchError::InvalidPostStatus);
}

#[test]
fn all_or_nothing_ask_refunds_when_the_goal_is_missed() {
    let mut env = Env::new();
    let creator = env.creator("alice", 0);
    let ann = env.user(100 * USDC);
    let ben = env.user(100 * USDC);
    let post = env.create_ask(&creator, 100 * USDC, DAY, FundingMode::AllOrNothing);

    ok(env.contribute(&ann, &post, 30 * USDC));
    ok(env.contribute(&ben, &post, 20 * USDC));

    // Escrow: neither side can take the money while the ask is open and below its goal.
    assert_error(env.claim(&creator, &post), VouchError::GoalNotReached);
    assert_error(env.refund(&ann, &post), VouchError::RefundNotAvailable);

    env.advance(DAY);
    assert_error(env.claim(&creator, &post), VouchError::NothingToClaim);

    // Anyone may push a refund; the tokens and the rent still go to the supporter.
    let ann_lamports = env.lamports(&ann.key());
    let stranger = env.user(0);
    ok(env.refund_as(&stranger.keypair, &ann, &post));
    assert_eq!(env.token_balance(&ann.token), 100 * USDC);
    assert!(env.lamports(&ann.key()) > ann_lamports, "contribution rent goes back to the supporter");
    assert!(!env.exists(&contribution_pda(&post, &ann.key())));
    assert_eq!(env.supporter_stats(&creator.key(), &ann.key()).total_amount, 0);

    // The contribution account is gone, so a second refund is impossible.
    assert_fails(env.refund(&ann, &post));

    ok(env.refund(&ben, &post));
    assert_eq!(env.token_balance(&ben.token), 100 * USDC);
    assert_eq!(env.token_balance(&vault_pda(&post)), 0);

    let state = env.post(&post);
    assert_eq!(state.status, PostStatus::Failed);
    assert_eq!(state.refunded_amount, 50 * USDC);
    assert_eq!(env.profile(&creator.key()).asks_funded, 0);
}

#[test]
fn refund_cannot_be_redirected_to_someone_elses_token_account() {
    let mut env = Env::new();
    let creator = env.creator("alice", 0);
    let ann = env.user(100 * USDC);
    let thief = env.user(0);
    let post = env.create_ask(&creator, 100 * USDC, DAY, FundingMode::AllOrNothing);
    ok(env.contribute(&ann, &post, 30 * USDC));
    env.advance(DAY);

    // Ann's contribution, thief's token account.
    let hijack = User {
        keypair: ann.keypair.insecure_clone(),
        token: thief.token,
    };
    assert_fails(env.refund_as(&thief.keypair, &hijack, &post));
    assert_eq!(env.token_balance(&thief.token), 0);
    ok(env.refund(&ann, &post));
}

#[test]
fn all_or_nothing_ask_pays_out_once_funded() {
    let mut env = Env::new();
    let creator = env.creator("alice", 0);
    let ann = env.user(200 * USDC);
    let post = env.create_ask(&creator, 100 * USDC, DAY, FundingMode::AllOrNothing);

    ok(env.contribute(&ann, &post, 120 * USDC));
    // Funded before the deadline: the creator may close the ask early.
    ok(env.claim(&creator, &post));
    assert_eq!(env.token_balance(&creator.token), 120 * USDC);
    assert_eq!(env.post(&post).status, PostStatus::Paid);
    assert_eq!(env.profile(&creator.key()).asks_funded, 1);

    assert_error(env.contribute(&ann, &post, USDC), VouchError::PostNotActive);
    assert_error(env.refund(&ann, &post), VouchError::RefundNotAvailable);
}

#[test]
fn all_or_nothing_ask_succeeds_at_the_deadline() {
    let mut env = Env::new();
    let creator = env.creator("alice", 0);
    let ann = env.user(200 * USDC);
    let post = env.create_ask(&creator, 100 * USDC, DAY, FundingMode::AllOrNothing);
    ok(env.contribute(&ann, &post, 100 * USDC));
    env.advance(DAY);

    // The permissionless crank writes the transition; a refund is not possible.
    let stranger = env.user(0);
    ok(env.sync(&stranger.keypair, &post));
    assert_eq!(env.post(&post).status, PostStatus::Succeeded);
    assert_error(env.refund(&ann, &post), VouchError::RefundNotAvailable);

    ok(env.claim(&creator, &post));
    assert_eq!(env.token_balance(&creator.token), 100 * USDC);
}

#[test]
fn cancelled_ask_refunds_everyone() {
    let mut env = Env::new();
    let creator = env.creator("alice", 0);
    let other = env.creator("mallory", 0);
    let ann = env.user(100 * USDC);
    let post = env.create_ask(&creator, 500 * USDC, DAY, FundingMode::KeepWhatYouRaise);
    ok(env.contribute(&ann, &post, 40 * USDC));

    // Another creator cannot cancel it.
    assert_fails(env.cancel(&other, &post));

    ok(env.cancel(&creator, &post));
    assert_eq!(env.post(&post).status, PostStatus::Cancelled);
    assert_error(env.contribute(&ann, &post, USDC), VouchError::PostNotActive);
    assert_error(env.claim(&creator, &post), VouchError::NothingToClaim);
    assert_error(env.cancel(&creator, &post), VouchError::CannotCancel);

    ok(env.refund(&ann, &post));
    assert_eq!(env.token_balance(&ann.token), 100 * USDC);
}

#[test]
fn tokens_sent_straight_to_the_vault_do_not_change_the_accounting() {
    let mut env = Env::new();
    let creator = env.creator("alice", 0);
    let ann = env.user(100 * USDC);
    let post = env.create_ask(&creator, 100 * USDC, DAY, FundingMode::AllOrNothing);
    ok(env.contribute(&ann, &post, 60 * USDC));

    // "Donate" 40 USDC to the vault behind the program's back to fake a reached goal.
    let vault = vault_pda(&post);
    let mut account = env.svm.get_account(&vault).unwrap();
    account.data[64..72].copy_from_slice(&(100 * USDC).to_le_bytes());
    env.svm.set_account(vault, account).unwrap();
    assert_eq!(env.token_balance(&vault), 100 * USDC);

    assert_error(env.claim(&creator, &post), VouchError::GoalNotReached);
    env.advance(DAY);
    ok(env.refund(&ann, &post));
    assert_eq!(env.token_balance(&ann.token), 100 * USDC, "the supporter gets back exactly what they put in");
}

// ---------------------------------------------------------------------------
// Tips
// ---------------------------------------------------------------------------

#[test]
fn tips_go_straight_to_the_creator_and_count_as_support() {
    let mut env = Env::new();
    let creator = env.creator("alice", 0);
    let fan = env.user(50 * USDC);

    assert_error(env.tip(&fan, &creator, 100), VouchError::AmountTooSmall);

    ok(env.tip(&fan, &creator, 3 * USDC));
    ok(env.tip(&fan, &creator, 4 * USDC));
    assert_eq!(env.token_balance(&creator.token), 7 * USDC);
    assert_eq!(env.token_balance(&fan.token), 43 * USDC);

    let stats = env.supporter_stats(&creator.key(), &fan.key());
    assert_eq!(stats.total_amount, 7 * USDC);
    assert_eq!(stats.tx_count, 2);
    assert_eq!(stats.first_ts, T0);

    let profile = env.profile(&creator.key());
    assert_eq!(profile.total_tips, 7 * USDC);
    assert_eq!(profile.total_received, 7 * USDC);

    // Contributions to posts add to the same lifetime total.
    let post = env.create_ask(&creator, 100 * USDC, DAY, FundingMode::KeepWhatYouRaise);
    ok(env.contribute(&fan, &post, 5 * USDC));
    assert_eq!(env.supporter_stats(&creator.key(), &fan.key()).total_amount, 12 * USDC);
}

#[test]
fn tip_must_land_in_the_creators_own_token_account() {
    let mut env = Env::new();
    let creator = env.creator("alice", 0);
    let fan = env.user(50 * USDC);
    let thief = env.user(0);

    // Pretend to tip alice while pointing at the thief's token account.
    let fake_creator = User {
        keypair: creator.keypair.insecure_clone(),
        token: thief.token,
    };
    assert_fails(env.tip(&fan, &fake_creator, USDC));
    assert_eq!(env.token_balance(&thief.token), 0);
}
