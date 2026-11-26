use anchor_lang::prelude::*;

use crate::constants::{MAX_USERNAME_LEN, MIN_USERNAME_LEN};

/// On-chain identity and reputation of a creator. PDA: `["profile", authority]`.
///
/// Display name, bio and avatar live off-chain; everything here is written only by the program,
/// so the counters cannot be faked.
#[account]
#[derive(InitSpace)]
pub struct Profile {
    pub authority: Pubkey,
    pub created_ts: i64,
    /// Number of posts created so far; also the id of the next post.
    pub post_count: u64,
    /// Tokens actually paid out to this creator: claims plus tips.
    pub total_received: u64,
    /// Part of `total_received` that came from direct tips.
    pub total_tips: u64,
    pub asks_funded: u32,
    pub promises_kept: u32,
    pub promises_broken: u32,
    pub auctions_held: u32,
    pub bump: u8,
    pub _reserved: [u8; 32],
    #[max_len(20)]
    pub username: String,
}

/// Reserves a username. PDA: `["username", username]`. Lets anyone resolve `@name` to a wallet.
#[account]
#[derive(InitSpace)]
pub struct UsernameRecord {
    pub authority: Pubkey,
    pub bump: u8,
}

/// Usernames are lowercase so that `@Alice` and `@alice` cannot both exist.
pub fn is_valid_username(username: &str) -> bool {
    let len = username.len();
    len >= MIN_USERNAME_LEN as usize
        && len <= MAX_USERNAME_LEN as usize
        && username
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
}

#[cfg(test)]
mod tests {
    use super::is_valid_username;

    #[test]
    fn username_rules() {
        assert!(is_valid_username("alice"));
        assert!(is_valid_username("a_1"));
        assert!(is_valid_username("abcdefghij0123456789"));
        assert!(!is_valid_username("ab"));
        assert!(!is_valid_username("abcdefghij01234567890"));
        assert!(!is_valid_username("Alice"));
        assert!(!is_valid_username("al ice"));
        assert!(!is_valid_username("алиса"));
    }
}
