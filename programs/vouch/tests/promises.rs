//! Bonded promises: funding, proof, review, disputes, slashing.

mod common;

use {
    common::*,
    vouch::{
        constants::ARBITER_TIMEOUT_SECS,
        error::VouchError,
        state::{PostKind, PostStatus},
    },
};

const GOAL: u64 = 100 * USDC;
const BOND: u64 = 10 * USDC;

/// A promise funded to its goal by two supporters (60 + 40) plus the three wallets involved.
fn funded_promise(env: &mut Env) -> (User, User, User, anchor_lang::prelude::Pubkey) {
    let creator = env.creator("maker", 50 * USDC);
    let ann = env.user(200 * USDC);
    let ben = env.user(200 * USDC);
    let post = env.create_promise(&creator, GOAL, BOND);
    ok(env.contribute(&ann, &post, 60 * USDC));
    ok(env.contribute(&ben, &post, 40 * USDC));
    (creator, ann, ben, post)
}

#[test]
fn creating_a_promise_locks_the_bond() {
    let mut env = Env::new();
    let creator = env.creator("maker", 50 * USDC);

    // 10% of the goal is the minimum bond.
    let (_, result) = env.try_create_promise(&creator, GOAL, BOND - 1, DAY, DAY, DAY);
    assert_error(result, VouchError::BondTooSmall);
    let (_, result) = env.try_create_promise(&creator, GOAL, BOND, DAY, DAY, 10);
    assert_error(result, VouchError::InvalidReviewPeriod);
    let (_, result) = env.try_create_promise(&creator, GOAL, BOND, DAY, 10, DAY);
    assert_error(result, VouchError::InvalidDeliveryPeriod);
    // More bond than the creator owns: the token transfer fails.
    let (_, result) = env.try_create_promise(&creator, GOAL, 51 * USDC, DAY, DAY, DAY);
    assert_fails(result);

    let post = env.create_promise(&creator, GOAL, BOND);
    let state = env.post(&post);
    assert_eq!(state.kind, PostKind::Promise);
    assert_eq!(state.bond_amount, BOND);
    assert_eq!(state.deliver_by_ts, T0 + DAY + 2 * DAY);
    assert_eq!(state.review_secs, DAY);
    assert_eq!(env.token_balance(&vault_pda(&post)), BOND);
    assert_eq!(env.token_balance(&creator.token), 40 * USDC);
}

#[test]
fn bond_minimum_rounds_up() {
    let mut env = Env::new();
    let creator = env.creator("maker", 50 * USDC);
    // 10% of 0.010005 USDC is 1000.5 base units: 1000 is not enough, 1001 is.
    let (_, result) = env.try_create_promise(&creator, 10_005, 1_000, DAY, DAY, DAY);
    assert_error(result, VouchError::BondTooSmall);
    let (_, result) = env.try_create_promise(&creator, 10_005, 1_001, DAY, DAY, DAY);
    ok(result);
}

#[test]
fn unanimous_approval_pays_the_creator_immediately() {
    let mut env = Env::new();
    let (creator, ann, ben, post) = funded_promise(&mut env);

    // Money is frozen: no claim, no refund while the promise is open.
    assert_error(env.claim(&creator, &post), VouchError::InvalidPostStatus);
    assert_error(env.refund(&ann, &post), VouchError::RefundNotAvailable);
    // Voting is not open yet.
    assert_error(env.approve(&ann, &post), VouchError::NotInReview);
    assert_error(env.dispute(&ann, &post), VouchError::NotInReview);

    // The goal is reached, so the creator may deliver before the funding deadline.
    ok(env.submit_proof(&creator, &post));
    let state = env.post(&post);
    assert_eq!(state.status, PostStatus::InReview);
    assert_eq!(state.proof_hash, [9u8; 32]);
    assert_eq!(state.review_deadline_ts, T0 + DAY);
    // Funding is closed once the proof is in.
    assert_error(env.contribute(&ann, &post, USDC), VouchError::PostNotActive);
    assert_error(env.submit_proof(&creator, &post), VouchError::ProofNotExpected);

    // Only supporters vote, and only once.
    let outsider = env.user(0);
    assert_fails(env.approve(&outsider, &post));
    ok(env.approve(&ann, &post));
    assert_error(env.approve(&ann, &post), VouchError::AlreadyApproved);

    // 60% approved, but the challenge window (half of the review) is still running.
    assert_eq!(env.post(&post).status, PostStatus::InReview);
    assert_error(env.claim(&creator, &post), VouchError::InvalidPostStatus);

    // The last supporter approves: nobody is left to object.
    ok(env.approve(&ben, &post));
    assert_eq!(env.post(&post).status, PostStatus::Succeeded);
    assert_error(env.dispute(&ben, &post), VouchError::NotInReview);

    ok(env.claim(&creator, &post));
    assert_eq!(env.token_balance(&creator.token), 40 * USDC + GOAL + BOND);
    assert_eq!(env.token_balance(&vault_pda(&post)), 0);

    let state = env.post(&post);
    assert_eq!(state.status, PostStatus::Paid);
    assert!(state.bond_returned);
    let profile = env.profile(&creator.key());
    assert_eq!(profile.promises_kept, 1);
    assert_eq!(profile.promises_broken, 0);
    assert_eq!(profile.total_received, GOAL, "the returned bond is not income");

    assert_error(env.claim(&creator, &post), VouchError::InvalidPostStatus);
    assert_error(env.refund(&ann, &post), VouchError::RefundNotAvailable);
}

#[test]
fn proof_is_rejected_before_the_goal_is_reached() {
    let mut env = Env::new();
    let creator = env.creator("maker", 50 * USDC);
    let ann = env.user(200 * USDC);
    let post = env.create_promise(&creator, GOAL, BOND);
    ok(env.contribute(&ann, &post, 99 * USDC));
    assert_error(env.submit_proof(&creator, &post), VouchError::ProofNotExpected);

    // Only the creator submits proofs.
    ok(env.contribute(&ann, &post, USDC));
    let impostor = User {
        keypair: ann.keypair.insecure_clone(),
        token: ann.token,
    };
    assert_fails(env.submit_proof(&impostor, &post));
    ok(env.submit_proof(&creator, &post));
}

#[test]
fn majority_approval_waits_for_the_challenge_window() {
    let mut env = Env::new();
    let (creator, ann, _ben, post) = funded_promise(&mut env);
    env.advance(DAY); // funding closes -> delivering
    ok(env.submit_proof(&creator, &post));
    let proof_ts = env.now();

    ok(env.approve(&ann, &post)); // 60% by amount
    env.set_time(proof_ts + DAY / 2 - 1);
    assert_error(env.claim(&creator, &post), VouchError::InvalidPostStatus);

    env.set_time(proof_ts + DAY / 2);
    ok(env.claim(&creator, &post));
    assert_eq!(env.token_balance(&creator.token), 40 * USDC + GOAL + BOND);
    assert_eq!(env.profile(&creator.key()).promises_kept, 1);
}

#[test]
fn minority_approval_is_not_enough_before_the_review_ends() {
    let mut env = Env::new();
    let (creator, _ann, ben, post) = funded_promise(&mut env);
    ok(env.submit_proof(&creator, &post));
    let proof_ts = env.now();

    ok(env.approve(&ben, &post)); // 40% by amount
    env.set_time(proof_ts + DAY - 1);
    assert_error(env.claim(&creator, &post), VouchError::InvalidPostStatus);

    // Silence from the rest counts as approval once the review window is over.
    env.set_time(proof_ts + DAY);
    ok(env.claim(&creator, &post));
}

#[test]
fn silence_approves_after_the_review_window() {
    let mut env = Env::new();
    let (creator, ann, _ben, post) = funded_promise(&mut env);
    ok(env.submit_proof(&creator, &post));
    env.advance(DAY);

    // Too late to dispute.
    assert_error(env.dispute(&ann, &post), VouchError::NotInReview);
    ok(env.claim(&creator, &post));
    assert_eq!(env.post(&post).status, PostStatus::Paid);
}

#[test]
fn lost_dispute_refunds_supporters_and_splits_the_bond() {
    let mut env = Env::new();
    let (creator, ann, ben, post) = funded_promise(&mut env);
    ok(env.submit_proof(&creator, &post));

    // An approval does not stop someone else from disputing.
    ok(env.approve(&ann, &post));
    let outsider = env.user(0);
    assert_fails(env.dispute(&outsider, &post));
    ok(env.dispute(&ben, &post));

    let state = env.post(&post);
    assert_eq!(state.status, PostStatus::Disputed);
    assert_eq!(state.disputed_by, ben.key());

    // Frozen until the arbiter rules, even after the review deadline.
    env.advance(2 * DAY);
    assert_error(env.claim(&creator, &post), VouchError::InvalidPostStatus);
    assert_error(env.refund(&ann, &post), VouchError::RefundNotAvailable);

    // Only the arbiter rules.
    let creator_keypair = creator.keypair.insecure_clone();
    assert_error(env.resolve(&creator_keypair, &post, true), VouchError::NotArbiter);

    let arbiter = env.arbiter.insecure_clone();
    ok(env.resolve(&arbiter, &post, false));
    let state = env.post(&post);
    assert_eq!(state.status, PostStatus::Failed);
    assert!(state.bond_slashed);
    assert_eq!(env.profile(&creator.key()).promises_broken, 1);
    assert_error(env.resolve(&arbiter, &post, true), VouchError::NotDisputed);

    // The creator gets nothing back, not even the bond.
    assert_error(env.claim(&creator, &post), VouchError::NothingToClaim);

    // Supporters get their money plus a pro-rata share of the bond: 6 and 4 USDC.
    ok(env.refund(&ann, &post));
    ok(env.refund(&ben, &post));
    assert_eq!(env.token_balance(&ann.token), 200 * USDC + 6 * USDC);
    assert_eq!(env.token_balance(&ben.token), 200 * USDC + 4 * USDC);
    assert_eq!(env.token_balance(&vault_pda(&post)), 0);
    assert_eq!(env.token_balance(&creator.token), 40 * USDC);

    // Counted once, no matter how many instructions touched the post afterwards.
    assert_eq!(env.profile(&creator.key()).promises_broken, 1);
    assert_eq!(env.profile(&creator.key()).promises_kept, 0);
}

#[test]
fn won_dispute_pays_the_creator() {
    let mut env = Env::new();
    let (creator, ann, _ben, post) = funded_promise(&mut env);
    ok(env.submit_proof(&creator, &post));
    ok(env.dispute(&ann, &post));

    let arbiter = env.arbiter.insecure_clone();
    ok(env.resolve(&arbiter, &post, true));
    assert_eq!(env.post(&post).status, PostStatus::Succeeded);

    ok(env.claim(&creator, &post));
    assert_eq!(env.token_balance(&creator.token), 40 * USDC + GOAL + BOND);
    assert_eq!(env.profile(&creator.key()).promises_kept, 1);
    assert_error(env.refund(&ann, &post), VouchError::RefundNotAvailable);
}

#[test]
fn dispute_without_a_ruling_unwinds_after_the_timeout() {
    let mut env = Env::new();
    let (creator, ann, ben, post) = funded_promise(&mut env);
    ok(env.submit_proof(&creator, &post));
    ok(env.dispute(&ann, &post));

    env.advance(ARBITER_TIMEOUT_SECS);
    // Nobody is punished: supporters are refunded, the creator takes the bond back.
    ok(env.refund(&ann, &post));
    ok(env.refund(&ben, &post));
    assert_eq!(env.token_balance(&ann.token), 200 * USDC);
    assert_eq!(env.token_balance(&ben.token), 200 * USDC);
    ok(env.claim(&creator, &post));
    assert_eq!(env.token_balance(&creator.token), 50 * USDC);
    assert_eq!(env.profile(&creator.key()).promises_broken, 0);

    // The arbiter is too late.
    let arbiter = env.arbiter.insecure_clone();
    assert_error(env.resolve(&arbiter, &post, true), VouchError::NotDisputed);
}

#[test]
fn missing_the_delivery_deadline_slashes_the_bond() {
    let mut env = Env::new();
    let (creator, ann, ben, post) = funded_promise(&mut env);

    // Funding closed, delivery window (2 days) running.
    env.advance(DAY);
    assert_error(env.refund(&ann, &post), VouchError::RefundNotAvailable);

    env.advance(2 * DAY + 1);
    assert_error(env.submit_proof(&creator, &post), VouchError::ProofNotExpected);

    ok(env.refund(&ann, &post));
    assert_eq!(env.token_balance(&ann.token), 200 * USDC + 6 * USDC);
    let state = env.post(&post);
    assert_eq!(state.status, PostStatus::Failed);
    assert!(state.bond_slashed);
    assert_eq!(env.profile(&creator.key()).promises_broken, 1);

    ok(env.refund(&ben, &post));
    assert_eq!(env.token_balance(&ben.token), 200 * USDC + 4 * USDC);
    assert_eq!(env.profile(&creator.key()).promises_broken, 1);
    assert_error(env.claim(&creator, &post), VouchError::NothingToClaim);
}

#[test]
fn bond_shares_round_down_and_never_overdraw_the_vault() {
    const CONTRIBUTION: u64 = 333_334;
    const ODD_BOND: u64 = 100_001;

    let mut env = Env::new();
    let creator = env.creator("maker", 50 * USDC);
    let supporters: Vec<User> = (0..3).map(|_| env.user(100 * USDC)).collect();
    // Goal of 1 USDC funded by three equal supporters; the bond does not divide evenly.
    let (post, result) = env.try_create_promise(&creator, USDC, ODD_BOND, DAY, DAY, DAY);
    ok(result);
    for supporter in &supporters {
        ok(env.contribute(supporter, &post, CONTRIBUTION));
    }
    env.advance(2 * DAY + 1);

    for supporter in &supporters {
        ok(env.refund(supporter, &post));
    }
    let paid_bond: u64 = supporters
        .iter()
        .map(|supporter| env.token_balance(&supporter.token) - 100 * USDC)
        .sum();
    assert!(paid_bond <= ODD_BOND);
    assert!(ODD_BOND - paid_bond < 3, "at most one base unit of dust per supporter");
    assert_eq!(env.token_balance(&vault_pda(&post)), ODD_BOND - paid_bond);
}

#[test]
fn unfunded_promise_returns_everything() {
    let mut env = Env::new();
    let creator = env.creator("maker", 50 * USDC);
    let ann = env.user(200 * USDC);
    let post = env.create_promise(&creator, GOAL, BOND);
    ok(env.contribute(&ann, &post, 70 * USDC));

    env.advance(DAY);
    assert_error(env.submit_proof(&creator, &post), VouchError::ProofNotExpected);

    ok(env.refund(&ann, &post));
    assert_eq!(env.token_balance(&ann.token), 200 * USDC, "no bond share: nothing was promised");
    ok(env.claim(&creator, &post));
    assert_eq!(env.token_balance(&creator.token), 50 * USDC, "the bond comes back in full");
    assert_error(env.claim(&creator, &post), VouchError::NothingToClaim);

    let profile = env.profile(&creator.key());
    assert_eq!(profile.promises_broken, 0);
    assert_eq!(profile.promises_kept, 0);
    assert_eq!(profile.total_received, 0);
}

#[test]
fn cancelling_before_the_goal_is_free_but_giving_up_afterwards_costs_the_bond() {
    let mut env = Env::new();
    let creator = env.creator("maker", 50 * USDC);
    let ann = env.user(200 * USDC);

    // Below the goal: no fault.
    let early = env.create_promise(&creator, GOAL, BOND);
    ok(env.contribute(&ann, &early, 50 * USDC));
    ok(env.cancel(&creator, &early));
    assert_eq!(env.post(&early).status, PostStatus::Cancelled);
    ok(env.claim(&creator, &early));
    ok(env.refund(&ann, &early));
    assert_eq!(env.token_balance(&creator.token), 50 * USDC);
    assert_eq!(env.token_balance(&ann.token), 200 * USDC);
    assert_eq!(env.profile(&creator.key()).promises_broken, 0);

    // Goal reached: the creator owes the work, walking away forfeits the bond.
    let late = env.create_promise(&creator, GOAL, BOND);
    ok(env.contribute(&ann, &late, GOAL));
    ok(env.cancel(&creator, &late));
    let state = env.post(&late);
    assert_eq!(state.status, PostStatus::Failed);
    assert!(state.bond_slashed);
    assert_eq!(env.profile(&creator.key()).promises_broken, 1);
    assert_error(env.claim(&creator, &late), VouchError::NothingToClaim);
    ok(env.refund(&ann, &late));
    assert_eq!(env.token_balance(&ann.token), 200 * USDC + BOND);

    // Under review it is too late to cancel.
    let reviewed = env.create_promise(&creator, GOAL, BOND);
    ok(env.contribute(&ann, &reviewed, GOAL));
    ok(env.submit_proof(&creator, &reviewed));
    assert_error(env.cancel(&creator, &reviewed), VouchError::CannotCancel);
}
