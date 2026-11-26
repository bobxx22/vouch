//! Wheel auctions: options, backing, the VRF request and callback, settlement.

mod common;

use {
    common::*,
    vouch::{
        constants::{AUCTION_GRACE_SECS, NO_WINNER, SPIN_RETRY_SECS},
        error::VouchError,
        state::{AuctionMode, PostKind, PostStatus},
        wheel,
    },
};

const RANDOMNESS: [u8; 32] = [
    11, 22, 33, 44, 55, 66, 77, 88, 99, 110, 121, 132, 143, 154, 165, 176, 187, 198, 209, 220, 231,
    242, 253, 8, 19, 30, 41, 52, 63, 74, 85, 96,
];

#[test]
fn auction_creation_validates_options() {
    let mut env = Env::new();
    let creator = env.creator("streamer", 0);

    let (_, result) = env.try_create_auction(&creator, AuctionMode::WheelElimination, &["only"], false, DAY);
    assert_error(result, VouchError::NotEnoughOptions);
    let (_, result) = env.try_create_auction(&creator, AuctionMode::WheelElimination, &["a", "a"], false, DAY);
    assert_error(result, VouchError::DuplicateOption);
    let (_, result) = env.try_create_auction(&creator, AuctionMode::WheelElimination, &["a", " "], false, DAY);
    assert_error(result, VouchError::InvalidOptionLabel);
    let long_label = "x".repeat(33);
    let (_, result) =
        env.try_create_auction(&creator, AuctionMode::WheelElimination, &["a", &long_label], false, DAY);
    assert_error(result, VouchError::InvalidOptionLabel);

    // Viewers may bring the options themselves.
    let (open, result) = env.try_create_auction(&creator, AuctionMode::WheelElimination, &[], true, DAY);
    ok(result);
    assert!(env.auction(&open).options.is_empty());

    let post = env.create_auction(&creator, AuctionMode::WheelElimination, &["Elden Ring", "Hades II"]);
    let state = env.post(&post);
    assert_eq!(state.kind, PostKind::Auction);
    assert_eq!(state.goal_amount, 0);
    let auction = env.auction(&post);
    assert_eq!(auction.post, post);
    assert_eq!(auction.mode, AuctionMode::WheelElimination);
    assert_eq!(auction.winner_index, NO_WINNER);
    assert_eq!(auction.options.len(), 2);
    assert_eq!(auction.options[1].label, "Hades II");
}

#[test]
fn sixteen_options_fit() {
    let mut env = Env::new();
    let creator = env.creator("streamer", 0);
    let post = env.create_auction(&creator, AuctionMode::WheelElimination, &["a", "b"]);
    for index in 2..16 {
        // Exactly 32 bytes, the longest label allowed.
        let label = format!("option-{index:02}-{}", "x".repeat(22));
        assert_eq!(label.len(), 32);
        ok(env.add_option(&creator, &post, &label));
    }
    assert_eq!(env.auction(&post).options.len(), 16);
    assert_error(env.add_option(&creator, &post, "one too many"), VouchError::TooManyOptions);

    // Only the creator adds free options.
    let other = env.creator("mallory", 0);
    assert_fails(env.add_option(&other, &post, "sneaky"));
}

#[test]
fn backing_options_and_viewer_options() {
    let mut env = Env::new();
    let creator = env.creator("streamer", 0);
    let ann = env.user(100 * USDC);
    let ben = env.user(100 * USDC);

    // Viewer options disabled.
    let closed = env.create_auction(&creator, AuctionMode::WheelElimination, &["a", "b"]);
    assert_error(
        env.back_new_option(&ann, &closed, 2, "c", 10 * USDC),
        VouchError::ViewerOptionsDisabled,
    );
    // An auction contribution must name an option and bring the auction account.
    assert_error(
        env.contribute_raw(&ann, &closed, USDC, None, None, true),
        VouchError::OptionRequired,
    );
    assert_error(
        env.contribute_raw(&ann, &closed, USDC, Some(0), None, false),
        VouchError::AuctionMismatch,
    );
    assert_error(env.back_option(&ann, &closed, 2, USDC), VouchError::InvalidOptionIndex);
    assert_error(env.back_option(&ann, &closed, 0, USDC / 2), VouchError::AmountTooSmall);
    assert_error(env.back_option(&creator, &closed, 0, USDC), VouchError::SelfContribution);

    ok(env.back_option(&ann, &closed, 0, 3 * USDC));
    ok(env.back_option(&ann, &closed, 1, 2 * USDC));
    ok(env.back_option(&ben, &closed, 1, 4 * USDC));
    let auction = env.auction(&closed);
    assert_eq!(auction.options[0].amount, 3 * USDC);
    assert_eq!(auction.options[1].amount, 6 * USDC);
    assert_eq!(auction.options[1].backers, 2);
    assert_eq!(env.post(&closed).raised_amount, 9 * USDC);
    assert_eq!(env.contribution(&closed, &ann.key()).amount, 5 * USDC);
    assert_eq!(env.supporter_stats(&creator.key(), &ann.key()).total_amount, 5 * USDC);

    // Viewer options enabled: a new option costs at least `new_option_min` (5 USDC here).
    let (open, result) = env.try_create_auction(&creator, AuctionMode::WheelElimination, &["a"], true, DAY);
    ok(result);
    assert_error(
        env.back_new_option(&ann, &open, 1, "mine", 2 * USDC),
        VouchError::AmountTooSmall,
    );
    // The caller pins the index the new option must get.
    assert_error(
        env.back_new_option(&ann, &open, 0, "mine", 5 * USDC),
        VouchError::InvalidOptionIndex,
    );
    assert_error(
        env.back_new_option(&ann, &open, 1, "a", 5 * USDC),
        VouchError::DuplicateOption,
    );
    ok(env.back_new_option(&ann, &open, 1, "mine", 5 * USDC));
    let auction = env.auction(&open);
    assert_eq!(auction.options.len(), 2);
    assert_eq!(auction.options[1].label, "mine");
    assert_eq!(auction.options[1].amount, 5 * USDC);

    // Asks have no options.
    let ask = env.create_ask(&creator, 10 * USDC, DAY, vouch::state::FundingMode::KeepWhatYouRaise);
    assert_error(
        env.contribute_raw(&ann, &ask, USDC, Some(0), None, false),
        VouchError::OptionNotExpected,
    );
}

/// The full wheel flow against the real VRF program: request, verified callback, payout.
#[test]
fn elimination_wheel_end_to_end() {
    let mut env = Env::new();
    env.load_vrf();
    let creator = env.creator("streamer", 0);
    let backers: Vec<User> = (0..4).map(|_| env.user(1_000 * USDC)).collect();
    let post = env.create_auction(
        &creator,
        AuctionMode::WheelElimination,
        &["Elden Ring", "Hades II", "Factorio", "Celeste", "Nobody picked me"],
    );

    // One backed option is not enough for a wheel.
    ok(env.back_option(&backers[0], &post, 0, 50 * USDC));
    assert_error(env.spin(&creator, &post), VouchError::NotEnoughBackedOptions);

    ok(env.back_option(&backers[1], &post, 1, 20 * USDC));
    ok(env.back_option(&backers[2], &post, 2, 5 * USDC));
    ok(env.back_option(&backers[3], &post, 3, 125 * USDC));
    let amounts = env.auction(&post).amounts();
    assert_eq!(amounts, vec![50 * USDC, 20 * USDC, 5 * USDC, 125 * USDC, 0]);

    // Nothing can be claimed and nobody but the creator can spin.
    assert_error(env.claim(&creator, &post), VouchError::InvalidPostStatus);
    let other = env.creator("mallory", 0);
    assert_fails(env.spin(&other, &post));
    // The wheel result cannot come from anyone but the VRF program.
    let forger = creator.keypair.insecure_clone();
    assert_fails(env.deliver_randomness_as(&forger, &post, RANDOMNESS));

    // Request: a CPI into the real VRF program, which stores the request in its queue and
    // takes the oracle fee from the creator.
    let queue_before = env.lamports(&VRF_QUEUE);
    let meta = ok(env.spin(&creator, &post));
    assert!(meta.logs.iter().any(|log| log.contains(&VRF_PROGRAM_ID.to_string())));
    assert_eq!(env.lamports(&VRF_QUEUE) - queue_before, 500_000);
    assert_eq!(env.post(&post).status, PostStatus::Spinning);
    assert_eq!(env.post(&post).spin_requested_ts, env.now());

    // Frozen while the oracle works: no more backing, no cancel, no second request, no settle.
    assert_error(env.back_option(&backers[0], &post, 0, USDC), VouchError::PostNotActive);
    assert_error(env.cancel(&creator, &post), VouchError::CannotCancel);
    assert_error(env.spin(&creator, &post), VouchError::SpinInProgress);
    assert_error(env.settle_auction(&creator, &post), VouchError::InvalidPostStatus);
    assert_error(env.add_option(&creator, &post, "late"), VouchError::PostNotActive);

    // Callback, signed by the VRF program's identity PDA for this program.
    env.advance(2);
    let meta = ok(env.deliver_randomness(&post, RANDOMNESS));
    println!("callback compute units: {}", meta.compute_units_consumed);
    assert!(meta.compute_units_consumed < 60_000, "the callback must stay cheap for the oracle");

    // The result on-chain equals the pure function of (amounts, randomness).
    let expected = wheel::settle_elimination(&amounts, &RANDOMNESS);
    let auction = env.auction(&post);
    assert_eq!(auction.randomness, RANDOMNESS);
    assert_eq!(auction.elimination_order, expected.elimination_order);
    assert_eq!(auction.winner_index, expected.winner_index);
    assert_eq!(auction.elimination_order.len(), 3);
    assert!(!auction.elimination_order.contains(&4), "unbacked options never enter the wheel");
    assert_eq!(auction.settled_ts, env.now());
    assert_eq!(env.post(&post).status, PostStatus::Succeeded);

    // A second callback is rejected: the result is final.
    assert_error(env.deliver_randomness(&post, [1u8; 32]), VouchError::NotSpinning);
    assert_error(env.spin(&creator, &post), VouchError::InvalidPostStatus);

    // Every token goes to the creator. Backers get nothing, whatever the wheel said.
    ok(env.claim(&creator, &post));
    assert_eq!(env.token_balance(&creator.token), 200 * USDC);
    assert_eq!(env.token_balance(&vault_pda(&post)), 0);
    for backer in &backers {
        assert_error(env.refund(backer, &post), VouchError::RefundNotAvailable);
    }
    let profile = env.profile(&creator.key());
    assert_eq!(profile.auctions_held, 1);
    assert_eq!(profile.total_received, 200 * USDC);
}

#[test]
fn callback_handles_sixteen_options_within_budget() {
    let mut env = Env::new();
    env.load_vrf();
    let creator = env.creator("streamer", 0);
    let backer = env.user(10_000 * USDC);
    let labels: Vec<String> = (0..16).map(|index| format!("option {index}")).collect();
    let (post, result) = env.try_create_auction(
        &creator,
        AuctionMode::WheelElimination,
        &labels.iter().map(String::as_str).collect::<Vec<_>>()[..8],
        false,
        DAY,
    );
    ok(result);
    for label in &labels[8..] {
        ok(env.add_option(&creator, &post, label));
    }
    for index in 0..16u8 {
        ok(env.back_option(&backer, &post, index, (index as u64 + 1) * 3 * USDC));
    }

    ok(env.spin(&creator, &post));
    env.advance(2);
    let meta = ok(env.deliver_randomness(&post, RANDOMNESS));
    println!("16-option callback compute units: {}", meta.compute_units_consumed);
    assert!(meta.compute_units_consumed < 150_000);

    let auction = env.auction(&post);
    assert_eq!(auction.elimination_order.len(), 15);
    let expected = wheel::settle_elimination(&auction.amounts(), &RANDOMNESS);
    assert_eq!(auction.elimination_order, expected.elimination_order);
    assert_eq!(auction.winner_index, expected.winner_index);
}

#[test]
fn instant_wheel_picks_one_winner() {
    let mut env = Env::new();
    env.load_vrf();
    let creator = env.creator("streamer", 0);
    let ann = env.user(1_000 * USDC);
    let post = env.create_auction(&creator, AuctionMode::WheelInstant, &["red", "green", "blue"]);
    ok(env.back_option(&ann, &post, 0, 10 * USDC));
    ok(env.back_option(&ann, &post, 2, 30 * USDC));

    // A wheel auction with two backed options cannot skip the wheel.
    assert_error(env.settle_auction(&creator, &post), VouchError::WheelRequired);

    ok(env.spin(&creator, &post));
    env.advance(2);
    ok(env.deliver_randomness(&post, RANDOMNESS));

    let auction = env.auction(&post);
    let expected = wheel::settle_instant(&auction.amounts(), &RANDOMNESS);
    assert_eq!(auction.winner_index, expected.winner_index);
    assert!(auction.winner_index == 0 || auction.winner_index == 2);
    assert!(auction.elimination_order.is_empty());
    ok(env.claim(&creator, &post));
    assert_eq!(env.token_balance(&creator.token), 40 * USDC);
}

#[test]
fn top_wins_needs_no_randomness() {
    let mut env = Env::new();
    env.load_vrf();
    let creator = env.creator("streamer", 0);
    let ann = env.user(1_000 * USDC);
    let post = env.create_auction(&creator, AuctionMode::TopWins, &["red", "green", "blue"]);

    // Nothing backed: there is nothing to settle.
    assert_error(env.settle_auction(&creator, &post), VouchError::NotEnoughBackedOptions);

    ok(env.back_option(&ann, &post, 1, 10 * USDC));
    ok(env.back_option(&ann, &post, 2, 10 * USDC));
    ok(env.back_option(&ann, &post, 0, 4 * USDC));
    assert_error(env.spin(&creator, &post), VouchError::WheelNotUsed);

    let other = env.creator("mallory", 0);
    assert_fails(env.settle_auction(&other, &post));

    ok(env.settle_auction(&creator, &post));
    let auction = env.auction(&post);
    assert_eq!(auction.winner_index, 1, "ties go to the earlier option");
    assert_eq!(auction.randomness, [0u8; 32]);
    assert_eq!(env.post(&post).status, PostStatus::Succeeded);
    ok(env.claim(&creator, &post));
    assert_eq!(env.token_balance(&creator.token), 24 * USDC);
}

#[test]
fn wheel_auction_with_a_single_backed_option_settles_without_the_wheel() {
    let mut env = Env::new();
    let creator = env.creator("streamer", 0);
    let ann = env.user(100 * USDC);
    let post = env.create_auction(&creator, AuctionMode::WheelElimination, &["red", "green"]);
    ok(env.back_option(&ann, &post, 1, 10 * USDC));
    ok(env.settle_auction(&creator, &post));
    assert_eq!(env.auction(&post).winner_index, 1);
}

#[test]
fn cancelled_auction_refunds_backers() {
    let mut env = Env::new();
    let creator = env.creator("streamer", 0);
    let ann = env.user(100 * USDC);
    let ben = env.user(100 * USDC);
    let post = env.create_auction(&creator, AuctionMode::WheelElimination, &["red", "green"]);
    ok(env.back_option(&ann, &post, 0, 30 * USDC));
    ok(env.back_option(&ben, &post, 1, 20 * USDC));

    ok(env.cancel(&creator, &post));
    assert_eq!(env.post(&post).status, PostStatus::Cancelled);
    ok(env.refund(&ann, &post));
    ok(env.refund(&ben, &post));
    assert_eq!(env.token_balance(&ann.token), 100 * USDC);
    assert_eq!(env.token_balance(&ben.token), 100 * USDC);
    assert_eq!(env.supporter_stats(&creator.key(), &ann.key()).total_amount, 0);
    assert_error(env.claim(&creator, &post), VouchError::NothingToClaim);
}

#[test]
fn abandoned_auction_becomes_refundable() {
    let mut env = Env::new();
    let creator = env.creator("streamer", 0);
    let ann = env.user(100 * USDC);
    let post = env.create_auction(&creator, AuctionMode::WheelElimination, &["red", "green"]);
    ok(env.back_option(&ann, &post, 0, 30 * USDC));

    // After the deadline backing is closed but the creator can still finish the auction.
    env.advance(DAY);
    assert_error(env.back_option(&ann, &post, 0, USDC), VouchError::PostNotActive);
    assert_error(env.refund(&ann, &post), VouchError::RefundNotAvailable);

    // The creator never comes back: after the grace period the escrow opens up.
    env.advance(AUCTION_GRACE_SECS);
    ok(env.refund(&ann, &post));
    assert_eq!(env.token_balance(&ann.token), 100 * USDC);
    assert_error(env.settle_auction(&creator, &post), VouchError::InvalidPostStatus);
}

#[test]
fn unanswered_spin_can_be_requested_again() {
    let mut env = Env::new();
    env.load_vrf();
    let creator = env.creator("streamer", 0);
    let ann = env.user(100 * USDC);
    let post = env.create_auction(&creator, AuctionMode::WheelElimination, &["red", "green"]);
    ok(env.back_option(&ann, &post, 0, 30 * USDC));
    ok(env.back_option(&ann, &post, 1, 20 * USDC));

    ok(env.spin(&creator, &post));
    env.advance(SPIN_RETRY_SECS - 1);
    assert_error(env.spin(&creator, &post), VouchError::SpinInProgress);
    env.advance(1);
    ok(env.spin(&creator, &post));

    env.advance(2);
    ok(env.deliver_randomness(&post, RANDOMNESS));
    assert_eq!(env.post(&post).status, PostStatus::Succeeded);
}

#[test]
fn spin_that_is_never_answered_ends_in_refunds() {
    let mut env = Env::new();
    env.load_vrf();
    let creator = env.creator("streamer", 0);
    let ann = env.user(100 * USDC);
    let post = env.create_auction(&creator, AuctionMode::WheelElimination, &["red", "green"]);
    ok(env.back_option(&ann, &post, 0, 30 * USDC));
    ok(env.back_option(&ann, &post, 1, 20 * USDC));
    ok(env.spin(&creator, &post));

    env.advance(AUCTION_GRACE_SECS);
    ok(env.refund(&ann, &post));
    assert_eq!(env.token_balance(&ann.token), 100 * USDC);
    assert_eq!(env.post(&post).status, PostStatus::Failed);
}

/// Asking the oracle again must not restart the clock that opens refunds: otherwise a creator
/// could keep backers' money frozen for as long as the oracle stays silent.
#[test]
fn asking_again_does_not_postpone_refunds() {
    let mut env = Env::new();
    env.load_vrf();
    let creator = env.creator("streamer", 0);
    let ann = env.user(100 * USDC);
    let post = env.create_auction(&creator, AuctionMode::WheelElimination, &["red", "green"]);
    ok(env.back_option(&ann, &post, 0, 30 * USDC));
    ok(env.back_option(&ann, &post, 1, 20 * USDC));

    ok(env.spin(&creator, &post));
    let first_request = env.now();

    // Six days of silence, then the creator asks again.
    env.advance(AUCTION_GRACE_SECS - DAY);
    ok(env.spin(&creator, &post));
    let state = env.post(&post);
    assert_eq!(state.status, PostStatus::Spinning);
    assert_eq!(state.spin_requested_ts, first_request, "the refund clock starts at the first request");
    assert_eq!(state.last_spin_ts, env.now());
    // The wait between two requests is measured from the latest one.
    env.advance(SPIN_RETRY_SECS - 1);
    assert_error(env.spin(&creator, &post), VouchError::SpinInProgress);

    // Seven days after the first request the escrow opens, whatever happened in between.
    env.set_time(first_request + AUCTION_GRACE_SECS);
    assert_error(env.spin(&creator, &post), VouchError::InvalidPostStatus);
    ok(env.refund(&ann, &post));
    assert_eq!(env.token_balance(&ann.token), 100 * USDC);
    assert_eq!(env.post(&post).status, PostStatus::Failed);
}

/// Once the grace period is over the auction is refundable, even if nobody has written that
/// status to the account yet. An answer that arrives after that must not settle it.
#[test]
fn late_answer_cannot_settle_an_expired_spin() {
    let mut env = Env::new();
    env.load_vrf();
    let creator = env.creator("streamer", 0);
    let ann = env.user(100 * USDC);
    let post = env.create_auction(&creator, AuctionMode::WheelElimination, &["red", "green"]);
    ok(env.back_option(&ann, &post, 0, 30 * USDC));
    ok(env.back_option(&ann, &post, 1, 20 * USDC));
    ok(env.spin(&creator, &post));

    env.advance(AUCTION_GRACE_SECS);
    assert_error(env.deliver_randomness(&post, RANDOMNESS), VouchError::NotSpinning);
    assert_eq!(env.auction(&post).winner_index, NO_WINNER);

    ok(env.refund(&ann, &post));
    assert_eq!(env.token_balance(&ann.token), 100 * USDC);
    assert_error(env.claim(&creator, &post), VouchError::NothingToClaim);
}
