//! Pure wheel math.
//!
//! Everything here is a deterministic function of the 32-byte VRF output and the amounts backing
//! each option, so anyone can recompute the result off-chain. The web app runs a byte-for-byte
//! port of this module to animate the wheel and to show a "verified" check next to the result.
//!
//! Round `n` uses `sha256(randomness || n)`; the first 16 bytes, read as a little-endian `u128`,
//! are reduced modulo the total weight of the options still in play.

use solana_sha256_hasher::hashv;

use crate::constants::{NO_WINNER, WHEEL_WEIGHT_SCALE};

/// Result of settling an auction.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WheelOutcome {
    /// Option indices in the order they were knocked out (empty unless the mode is elimination).
    pub elimination_order: Vec<u8>,
    /// Index of the winning option, or [`NO_WINNER`] when no option had any backing.
    pub winner_index: u8,
}

/// Uniform draw in `[0, total)` for the given round. `total` must be non-zero.
pub fn draw(randomness: &[u8; 32], round: u8, total: u128) -> u128 {
    let hash = hashv(&[randomness.as_ref(), &[round]]).to_bytes();
    let mut low = [0u8; 16];
    low.copy_from_slice(&hash[..16]);
    u128::from_le_bytes(low) % total
}

/// Weight of an option on the elimination wheel: inversely proportional to its backing.
pub fn elimination_weight(amount: u64) -> u64 {
    if amount == 0 {
        0
    } else {
        WHEEL_WEIGHT_SCALE / amount
    }
}

/// Picks the first candidate whose cumulative weight exceeds `target`.
fn pick(candidates: &[(u8, u128)], target: u128) -> usize {
    let mut cumulative: u128 = 0;
    for (position, (_, weight)) in candidates.iter().enumerate() {
        cumulative = cumulative.saturating_add(*weight);
        if target < cumulative {
            return position;
        }
    }
    candidates.len().saturating_sub(1)
}

/// Elimination wheel: every round one option is knocked out with probability inversely
/// proportional to its backing; the last option standing wins.
///
/// Options without backing are not on the wheel.
pub fn settle_elimination(amounts: &[u64], randomness: &[u8; 32]) -> WheelOutcome {
    let mut alive: Vec<(u8, u128)> = amounts
        .iter()
        .enumerate()
        .filter(|(_, amount)| **amount > 0)
        .map(|(index, amount)| (index as u8, elimination_weight(*amount) as u128))
        .collect();

    let mut elimination_order = Vec::with_capacity(alive.len().saturating_sub(1));
    let mut round: u8 = 0;
    while alive.len() > 1 {
        let total: u128 = alive.iter().map(|(_, weight)| *weight).sum();
        // Weights only reach zero for absurdly large amounts; fall back to the first option.
        let position = if total == 0 {
            0
        } else {
            pick(&alive, draw(randomness, round, total))
        };
        let (index, _) = alive.remove(position);
        elimination_order.push(index);
        round = round.saturating_add(1);
    }

    WheelOutcome {
        elimination_order,
        winner_index: alive.first().map(|(index, _)| *index).unwrap_or(NO_WINNER),
    }
}

/// Single spin: an option wins with probability proportional to its backing.
pub fn settle_instant(amounts: &[u64], randomness: &[u8; 32]) -> WheelOutcome {
    let candidates: Vec<(u8, u128)> = amounts
        .iter()
        .enumerate()
        .filter(|(_, amount)| **amount > 0)
        .map(|(index, amount)| (index as u8, *amount as u128))
        .collect();

    let total: u128 = candidates.iter().map(|(_, weight)| *weight).sum();
    let winner_index = if total == 0 {
        NO_WINNER
    } else {
        candidates[pick(&candidates, draw(randomness, 0, total))].0
    };

    WheelOutcome {
        elimination_order: Vec::new(),
        winner_index,
    }
}

/// No randomness: the option with the largest backing wins, ties go to the earliest option.
pub fn settle_top(amounts: &[u64]) -> WheelOutcome {
    let mut winner_index = NO_WINNER;
    let mut best: u64 = 0;
    for (index, amount) in amounts.iter().enumerate() {
        if *amount > best {
            best = *amount;
            winner_index = index as u8;
        }
    }
    WheelOutcome {
        elimination_order: Vec::new(),
        winner_index,
    }
}

/// Number of options that have any backing.
pub fn backed_options(amounts: &[u64]) -> usize {
    amounts.iter().filter(|amount| **amount > 0).count()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seed(byte: u8) -> [u8; 32] {
        let mut randomness = [0u8; 32];
        for (i, slot) in randomness.iter_mut().enumerate() {
            *slot = byte.wrapping_mul(31).wrapping_add(i as u8);
        }
        randomness
    }

    #[test]
    fn elimination_removes_all_but_one() {
        let amounts = [5_000_000, 0, 20_000_000, 1_000_000, 7_500_000];
        let outcome = settle_elimination(&amounts, &seed(7));
        assert_eq!(outcome.elimination_order.len(), 3);
        assert!(!outcome.elimination_order.contains(&1), "unbacked option is never on the wheel");
        assert!(!outcome.elimination_order.contains(&outcome.winner_index));
        let mut seen = outcome.elimination_order.clone();
        seen.push(outcome.winner_index);
        seen.sort_unstable();
        assert_eq!(seen, vec![0, 2, 3, 4]);
    }

    #[test]
    fn elimination_is_deterministic() {
        let amounts = [1_000_000, 2_000_000, 3_000_000, 4_000_000];
        assert_eq!(
            settle_elimination(&amounts, &seed(1)),
            settle_elimination(&amounts, &seed(1))
        );
    }

    #[test]
    fn bigger_backing_survives_more_often() {
        // Option 0 has 10x the backing of each other option, so it should win far more often
        // than the uniform 25%.
        let amounts = [10_000_000, 1_000_000, 1_000_000, 1_000_000];
        let mut wins = 0;
        for i in 0..=255u8 {
            if settle_elimination(&amounts, &seed(i)).winner_index == 0 {
                wins += 1;
            }
        }
        assert!(wins > 150, "big option won only {wins}/256 times");
    }

    #[test]
    fn instant_is_proportional() {
        let amounts = [9_000_000, 1_000_000];
        let mut wins = 0;
        for i in 0..=255u8 {
            if settle_instant(&amounts, &seed(i)).winner_index == 0 {
                wins += 1;
            }
        }
        assert!((200..=250).contains(&wins), "expected ~90%, got {wins}/256");
    }

    #[test]
    fn top_wins_breaks_ties_by_index() {
        assert_eq!(settle_top(&[3, 9, 9, 1]).winner_index, 1);
        assert_eq!(settle_top(&[0, 0]).winner_index, NO_WINNER);
    }

    #[test]
    fn single_backed_option_wins_without_rounds() {
        let outcome = settle_elimination(&[0, 4_000_000, 0], &seed(3));
        assert!(outcome.elimination_order.is_empty());
        assert_eq!(outcome.winner_index, 1);
    }

    /// Prints reference vectors consumed by the TypeScript port's tests.
    /// Run with `cargo test -p vouch --lib wheel::tests::print_vectors -- --nocapture --ignored`.
    #[test]
    #[ignore]
    fn print_vectors() {
        let cases: Vec<Vec<u64>> = vec![
            vec![5_000_000, 0, 20_000_000, 1_000_000, 7_500_000],
            vec![1_000_000, 2_000_000, 3_000_000, 4_000_000],
            vec![10_000, 999_999_999_999, 123_456_789],
            vec![250_000_000; 16],
            vec![1_000_000, 1_000_000],
            (1..=16).map(|i| i * 1_370_000).collect(),
        ];
        println!("[");
        let mut first = true;
        for (case_index, amounts) in cases.iter().enumerate() {
            for byte in [0u8, 1, 42, 200] {
                let randomness = seed(byte.wrapping_add(case_index as u8));
                let elimination = settle_elimination(amounts, &randomness);
                let instant = settle_instant(amounts, &randomness);
                let top = settle_top(amounts);
                if !first {
                    println!(",");
                }
                first = false;
                print!(
                    "  {{\"amounts\": {:?}, \"randomness\": {:?}, \"eliminationOrder\": {:?}, \"eliminationWinner\": {}, \"instantWinner\": {}, \"topWinner\": {}}}",
                    amounts.iter().map(|a| a.to_string()).collect::<Vec<_>>(),
                    randomness.to_vec(),
                    elimination.elimination_order,
                    elimination.winner_index,
                    instant.winner_index,
                    top.winner_index
                );
            }
        }
        println!("\n]");
    }
}
