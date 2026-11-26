//! Shared LiteSVM harness for the program's integration tests.
//!
//! The compiled program (`target/deploy/vouch.so`) runs inside an in-process SVM together with
//! the real SPL Token program, so every test exercises the same bytecode that gets deployed.

#![allow(dead_code)]

use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{
            bpf_loader_upgradeable, instruction::Instruction, program_option::COption,
            program_pack::Pack, system_program,
        },
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    anchor_spl::token::spl_token::{
        self,
        state::{Account as SplTokenAccount, AccountState, Mint as SplMint},
    },
    litesvm::{
        types::{FailedTransactionMetadata, TransactionMetadata},
        LiteSVM,
    },
    solana_account::Account,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
    vouch::{
        constants::*,
        error::VouchError,
        instructions::{
            CreateAskArgs, CreateAuctionArgs, CreatePromiseArgs, InitializeConfigArgs,
            UpdateConfigArgs,
        },
        state::{
            Auction, AuctionMode, Contribution, FundingMode, GlobalConfig, Post, Profile,
            SupporterStats,
        },
    },
};

pub const USDC: u64 = 1_000_000;
pub const DECIMALS: u8 = 6;
/// A realistic wall-clock start so that no timestamp is ever zero.
pub const T0: i64 = 1_800_000_000;
pub const HOUR: i64 = 3_600;
pub const DAY: i64 = 86_400;
pub const FAUCET_AMOUNT: u64 = 1_000 * USDC;
pub const FAUCET_COOLDOWN: i64 = HOUR;

pub const VRF_PROGRAM_ID: Pubkey = ephemeral_vrf_sdk::consts::VRF_PROGRAM_ID;
pub const VRF_QUEUE: Pubkey = ephemeral_vrf_sdk::consts::DEFAULT_QUEUE;
pub const SLOT_HASHES: Pubkey =
    anchor_lang::pubkey!("SysvarS1otHashes111111111111111111111111111");

pub type TxResult = Result<TransactionMetadata, FailedTransactionMetadata>;

/// A wallet with SOL and a funded token account.
pub struct User {
    pub keypair: Keypair,
    pub token: Pubkey,
}

impl User {
    pub fn key(&self) -> Pubkey {
        self.keypair.pubkey()
    }
}

pub struct Env {
    pub svm: LiteSVM,
    pub admin: Keypair,
    pub arbiter: Keypair,
    pub mint: Pubkey,
}

// ---------------------------------------------------------------------------
// PDAs
// ---------------------------------------------------------------------------

pub fn program_id() -> Pubkey {
    vouch::id()
}

pub fn config_pda() -> Pubkey {
    Pubkey::find_program_address(&[CONFIG_SEED], &program_id()).0
}

pub fn profile_pda(authority: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[PROFILE_SEED, authority.as_ref()], &program_id()).0
}

pub fn username_pda(username: &str) -> Pubkey {
    Pubkey::find_program_address(&[USERNAME_SEED, username.as_bytes()], &program_id()).0
}

pub fn post_pda(creator: &Pubkey, id: u64) -> Pubkey {
    Pubkey::find_program_address(
        &[POST_SEED, creator.as_ref(), &id.to_le_bytes()],
        &program_id(),
    )
    .0
}

pub fn vault_pda(post: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[VAULT_SEED, post.as_ref()], &program_id()).0
}

pub fn auction_pda(post: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[AUCTION_SEED, post.as_ref()], &program_id()).0
}

pub fn contribution_pda(post: &Pubkey, supporter: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[CONTRIBUTION_SEED, post.as_ref(), supporter.as_ref()],
        &program_id(),
    )
    .0
}

pub fn supporter_stats_pda(creator: &Pubkey, supporter: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[SUPPORTER_SEED, creator.as_ref(), supporter.as_ref()],
        &program_id(),
    )
    .0
}

pub fn faucet_receipt_pda(recipient: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[FAUCET_SEED, recipient.as_ref()], &program_id()).0
}

pub fn program_data_pda() -> Pubkey {
    Pubkey::find_program_address(&[program_id().as_ref()], &bpf_loader_upgradeable::ID).0
}

pub fn program_identity_pda() -> Pubkey {
    Pubkey::find_program_address(&[b"identity"], &program_id()).0
}

/// The PDA the VRF program signs callbacks with for this program.
pub fn vrf_identity_pda() -> Pubkey {
    Pubkey::find_program_address(&[b"identity", program_id().as_ref()], &VRF_PROGRAM_ID).0
}

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------

impl Env {
    /// Boots the SVM, loads the program, creates the test mint and initializes the config.
    pub fn new() -> Self {
        let mut env = Self::without_config();
        env.init_config(&env.admin.insecure_clone()).expect("config init");
        env
    }

    /// Same as [`Env::new`] but leaves the config uninitialized.
    pub fn without_config() -> Self {
        // Signature verification is off so that tests can impersonate the VRF program's
        // identity PDA when delivering randomness. Every other signer is still a real keypair,
        // and the program's own `Signer` checks run exactly as on-chain.
        let mut svm = LiteSVM::new().with_sigverify(false);
        let program_bytes = include_bytes!(concat!(
            env!("CARGO_TARGET_TMPDIR"),
            "/../deploy/vouch.so"
        ));
        svm.add_program(program_id(), program_bytes).unwrap();

        let admin = Keypair::new();
        let arbiter = Keypair::new();
        svm.airdrop(&admin.pubkey(), 100_000_000_000).unwrap();
        svm.airdrop(&arbiter.pubkey(), 10_000_000_000).unwrap();

        // LiteSVM deploys programs without an upgrade authority; make the admin the authority,
        // as the deployer is on a real cluster.
        let mut program_data = svm.get_account(&program_data_pda()).unwrap();
        program_data.data[12] = 1;
        program_data.data[13..45].copy_from_slice(admin.pubkey().as_ref());
        svm.set_account(program_data_pda(), program_data).unwrap();

        // Test mint whose authority is the config PDA, exactly like the devnet "USDC".
        let mint = Keypair::new().pubkey();
        let mut mint_data = vec![0u8; SplMint::LEN];
        SplMint {
            mint_authority: COption::Some(config_pda()),
            supply: 0,
            decimals: DECIMALS,
            is_initialized: true,
            freeze_authority: COption::None,
        }
        .pack_into_slice(&mut mint_data);
        svm.set_account(
            mint,
            Account {
                lamports: svm.minimum_balance_for_rent_exemption(SplMint::LEN),
                data: mint_data,
                owner: spl_token::ID,
                executable: false,
                rent_epoch: 0,
            },
        )
        .unwrap();

        let mut env = Self {
            svm,
            admin,
            arbiter,
            mint,
        };
        env.set_time(T0);
        env
    }

    pub fn init_config(&mut self, signer: &Keypair) -> TxResult {
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::AdminInitializeConfig {
                args: InitializeConfigArgs {
                    arbiter: self.arbiter.pubkey(),
                    faucet_amount: FAUCET_AMOUNT,
                    faucet_cooldown_secs: FAUCET_COOLDOWN,
                },
            }
            .data(),
            vouch::accounts::AdminInitializeConfig {
                admin: signer.pubkey(),
                config: config_pda(),
                mint: self.mint,
                program_data: program_data_pda(),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[signer])
    }

    pub fn update_config(&mut self, signer: &Keypair, args: UpdateConfigArgs) -> TxResult {
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::AdminUpdateConfig { args }.data(),
            vouch::accounts::AdminUpdateConfig {
                admin: signer.pubkey(),
                config: config_pda(),
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[signer])
    }

    // -- time ----------------------------------------------------------------

    pub fn now(&self) -> i64 {
        self.svm.get_sysvar::<Clock>().unix_timestamp
    }

    pub fn set_time(&mut self, unix_timestamp: i64) {
        let mut clock = self.svm.get_sysvar::<Clock>();
        clock.unix_timestamp = unix_timestamp;
        // Keep the slot moving too: the VRF program stamps requests with it.
        clock.slot += 1;
        self.svm.set_sysvar(&clock);
        // A fresh blockhash keeps otherwise identical transactions distinct.
        self.svm.expire_blockhash();
    }

    pub fn advance(&mut self, seconds: i64) {
        let now = self.now();
        self.set_time(now + seconds);
    }

    // -- transactions --------------------------------------------------------

    /// Sends a transaction paid by the first signer.
    pub fn send(&mut self, instructions: &[Instruction], signers: &[&Keypair]) -> TxResult {
        let payer = signers[0].pubkey();
        let message = Message::new_with_blockhash(
            instructions,
            Some(&payer),
            &self.svm.latest_blockhash(),
        );
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(message), signers)
            .expect("sign transaction");
        let result = self.svm.send_transaction(tx);
        // Identical instructions sent twice in a test must not collide on the signature.
        self.svm.expire_blockhash();
        result
    }

    /// Sends a transaction in which `fake_signer` is marked as a signer without a real signature.
    /// Only possible because the test SVM skips signature verification.
    pub fn send_with_fake_signer(
        &mut self,
        instructions: &[Instruction],
        payer: &Keypair,
        fake_signer: &Pubkey,
    ) -> TxResult {
        let message = Message::new_with_blockhash(
            instructions,
            Some(&payer.pubkey()),
            &self.svm.latest_blockhash(),
        );
        assert!(
            message.account_keys[..message.header.num_required_signatures as usize]
                .contains(fake_signer),
            "the fake signer must be a required signer of the instruction"
        );
        let placeholder = payer.sign_message(b"placeholder");
        let tx = VersionedTransaction {
            signatures: vec![placeholder; message.header.num_required_signatures as usize],
            message: VersionedMessage::Legacy(message),
        };
        let result = self.svm.send_transaction(tx);
        self.svm.expire_blockhash();
        result
    }

    // -- accounts ------------------------------------------------------------

    pub fn account<T: AccountDeserialize>(&self, address: &Pubkey) -> T {
        let account = self
            .svm
            .get_account(address)
            .unwrap_or_else(|| panic!("account {address} does not exist"));
        T::try_deserialize(&mut account.data.as_slice()).expect("deserialize account")
    }

    pub fn exists(&self, address: &Pubkey) -> bool {
        self.svm
            .get_account(address)
            .map(|account| account.lamports > 0 && !account.data.is_empty())
            .unwrap_or(false)
    }

    pub fn config(&self) -> GlobalConfig {
        self.account(&config_pda())
    }

    pub fn post(&self, post: &Pubkey) -> Post {
        self.account(post)
    }

    pub fn auction(&self, post: &Pubkey) -> Auction {
        self.account(&auction_pda(post))
    }

    pub fn profile(&self, authority: &Pubkey) -> Profile {
        self.account(&profile_pda(authority))
    }

    pub fn contribution(&self, post: &Pubkey, supporter: &Pubkey) -> Contribution {
        self.account(&contribution_pda(post, supporter))
    }

    pub fn supporter_stats(&self, creator: &Pubkey, supporter: &Pubkey) -> SupporterStats {
        self.account(&supporter_stats_pda(creator, supporter))
    }

    pub fn token_balance(&self, token_account: &Pubkey) -> u64 {
        let account = self.svm.get_account(token_account).expect("token account");
        SplTokenAccount::unpack(&account.data).expect("unpack token account").amount
    }

    pub fn lamports(&self, address: &Pubkey) -> u64 {
        self.svm.get_balance(address).unwrap_or(0)
    }

    // -- users ---------------------------------------------------------------

    /// Creates a wallet with SOL and a token account holding `tokens`.
    pub fn user(&mut self, tokens: u64) -> User {
        let keypair = Keypair::new();
        self.svm.airdrop(&keypair.pubkey(), 10_000_000_000).unwrap();
        let token = self.token_account(&keypair.pubkey(), tokens);
        User { keypair, token }
    }

    /// Creates a token account of the test mint owned by `owner`.
    pub fn token_account(&mut self, owner: &Pubkey, amount: u64) -> Pubkey {
        let address = Keypair::new().pubkey();
        let mut data = vec![0u8; SplTokenAccount::LEN];
        SplTokenAccount {
            mint: self.mint,
            owner: *owner,
            amount,
            delegate: COption::None,
            state: AccountState::Initialized,
            is_native: COption::None,
            delegated_amount: 0,
            close_authority: COption::None,
        }
        .pack_into_slice(&mut data);
        self.svm
            .set_account(
                address,
                Account {
                    lamports: self
                        .svm
                        .minimum_balance_for_rent_exemption(SplTokenAccount::LEN),
                    data,
                    owner: spl_token::ID,
                    executable: false,
                    rent_epoch: 0,
                },
            )
            .unwrap();
        address
    }

    /// Creates a wallet with a profile, ready to publish posts.
    pub fn creator(&mut self, username: &str, tokens: u64) -> User {
        let user = self.user(tokens);
        self.create_profile(&user, username).expect("create profile");
        user
    }

    // -- instructions --------------------------------------------------------

    pub fn create_profile(&mut self, user: &User, username: &str) -> TxResult {
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::UserCreateProfile {
                username: username.to_string(),
            }
            .data(),
            vouch::accounts::UserCreateProfile {
                authority: user.key(),
                profile: profile_pda(&user.key()),
                username_record: username_pda(username),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[&user.keypair])
    }

    pub fn claim_faucet(&mut self, payer: &Keypair, recipient: &Pubkey, recipient_token: &Pubkey) -> TxResult {
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::PublicClaimFaucet {}.data(),
            vouch::accounts::PublicClaimFaucet {
                payer: payer.pubkey(),
                recipient: *recipient,
                config: config_pda(),
                mint: self.mint,
                recipient_token: *recipient_token,
                receipt: faucet_receipt_pda(recipient),
                token_program: spl_token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[payer])
    }

    /// Id the creator's next post will get.
    pub fn next_post(&self, creator: &User) -> Pubkey {
        post_pda(&creator.key(), self.profile(&creator.key()).post_count)
    }

    pub fn try_create_ask(
        &mut self,
        creator: &User,
        goal_amount: u64,
        duration: i64,
        funding_mode: FundingMode,
        title: &str,
    ) -> (Pubkey, TxResult) {
        let post = self.next_post(creator);
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::CreatorCreateAsk {
                args: CreateAskArgs {
                    title: title.to_string(),
                    content_hash: [1u8; 32],
                    goal_amount,
                    deadline_ts: self.now() + duration,
                    funding_mode,
                },
            }
            .data(),
            vouch::accounts::CreatorCreateAsk {
                creator: creator.key(),
                config: config_pda(),
                profile: profile_pda(&creator.key()),
                post,
                vault: vault_pda(&post),
                mint: self.mint,
                token_program: spl_token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        let result = self.send(&[ix], &[&creator.keypair]);
        (post, result)
    }

    pub fn create_ask(
        &mut self,
        creator: &User,
        goal_amount: u64,
        duration: i64,
        funding_mode: FundingMode,
    ) -> Pubkey {
        let (post, result) = self.try_create_ask(creator, goal_amount, duration, funding_mode, "Help me out");
        result.expect("create ask");
        post
    }

    pub fn try_create_promise(
        &mut self,
        creator: &User,
        goal_amount: u64,
        bond_amount: u64,
        duration: i64,
        delivery_secs: i64,
        review_secs: i64,
    ) -> (Pubkey, TxResult) {
        let post = self.next_post(creator);
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::CreatorCreatePromise {
                args: CreatePromiseArgs {
                    title: "I will ship it".to_string(),
                    content_hash: [2u8; 32],
                    goal_amount,
                    deadline_ts: self.now() + duration,
                    bond_amount,
                    delivery_secs,
                    review_secs,
                },
            }
            .data(),
            vouch::accounts::CreatorCreatePromise {
                creator: creator.key(),
                config: config_pda(),
                profile: profile_pda(&creator.key()),
                post,
                vault: vault_pda(&post),
                creator_token: creator.token,
                mint: self.mint,
                token_program: spl_token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        let result = self.send(&[ix], &[&creator.keypair]);
        (post, result)
    }

    /// Promise with a 1 day funding window, 2 days to deliver and a 1 day review.
    pub fn create_promise(&mut self, creator: &User, goal_amount: u64, bond_amount: u64) -> Pubkey {
        let (post, result) =
            self.try_create_promise(creator, goal_amount, bond_amount, DAY, 2 * DAY, DAY);
        result.expect("create promise");
        post
    }

    pub fn try_create_auction(
        &mut self,
        creator: &User,
        mode: AuctionMode,
        options: &[&str],
        allow_viewer_options: bool,
        duration: i64,
    ) -> (Pubkey, TxResult) {
        let post = self.next_post(creator);
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::CreatorCreateAuction {
                args: CreateAuctionArgs {
                    title: "What should I play next?".to_string(),
                    content_hash: [3u8; 32],
                    deadline_ts: self.now() + duration,
                    mode,
                    options: options.iter().map(|label| label.to_string()).collect(),
                    allow_viewer_options,
                    min_contribution: USDC,
                    new_option_min: 5 * USDC,
                },
            }
            .data(),
            vouch::accounts::CreatorCreateAuction {
                creator: creator.key(),
                config: config_pda(),
                profile: profile_pda(&creator.key()),
                post,
                auction: auction_pda(&post),
                vault: vault_pda(&post),
                mint: self.mint,
                token_program: spl_token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        let result = self.send(&[ix], &[&creator.keypair]);
        (post, result)
    }

    pub fn create_auction(&mut self, creator: &User, mode: AuctionMode, options: &[&str]) -> Pubkey {
        let (post, result) = self.try_create_auction(creator, mode, options, false, DAY);
        result.expect("create auction");
        post
    }

    fn contribute_ix(
        &self,
        supporter: &User,
        post: &Pubkey,
        amount: u64,
        option_index: Option<u8>,
        new_option_label: Option<&str>,
        with_auction: bool,
    ) -> Instruction {
        let creator = self.post(post).creator;
        Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::SupporterContribute {
                amount,
                option_index,
                new_option_label: new_option_label.map(str::to_string),
            }
            .data(),
            vouch::accounts::SupporterContribute {
                supporter: supporter.key(),
                config: config_pda(),
                post: *post,
                auction: with_auction.then(|| auction_pda(post)),
                vault: vault_pda(post),
                supporter_token: supporter.token,
                contribution: contribution_pda(post, &supporter.key()),
                supporter_stats: supporter_stats_pda(&creator, &supporter.key()),
                mint: self.mint,
                token_program: spl_token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    /// Contribution to an ask or a promise.
    pub fn contribute(&mut self, supporter: &User, post: &Pubkey, amount: u64) -> TxResult {
        let ix = self.contribute_ix(supporter, post, amount, None, None, false);
        self.send(&[ix], &[&supporter.keypair])
    }

    /// Contribution to an existing auction option.
    pub fn back_option(&mut self, supporter: &User, post: &Pubkey, option: u8, amount: u64) -> TxResult {
        let ix = self.contribute_ix(supporter, post, amount, Some(option), None, true);
        self.send(&[ix], &[&supporter.keypair])
    }

    /// Contribution that introduces a new auction option at `option`.
    pub fn back_new_option(
        &mut self,
        supporter: &User,
        post: &Pubkey,
        option: u8,
        label: &str,
        amount: u64,
    ) -> TxResult {
        let ix = self.contribute_ix(supporter, post, amount, Some(option), Some(label), true);
        self.send(&[ix], &[&supporter.keypair])
    }

    /// Raw access for tests that need unusual argument combinations.
    pub fn contribute_raw(
        &mut self,
        supporter: &User,
        post: &Pubkey,
        amount: u64,
        option_index: Option<u8>,
        new_option_label: Option<&str>,
        with_auction: bool,
    ) -> TxResult {
        let ix = self.contribute_ix(supporter, post, amount, option_index, new_option_label, with_auction);
        self.send(&[ix], &[&supporter.keypair])
    }

    pub fn claim(&mut self, creator: &User, post: &Pubkey) -> TxResult {
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::CreatorClaim {}.data(),
            vouch::accounts::CreatorClaim {
                creator: creator.key(),
                config: config_pda(),
                profile: profile_pda(&creator.key()),
                post: *post,
                vault: vault_pda(post),
                creator_token: creator.token,
                mint: self.mint,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[&creator.keypair])
    }

    /// Refunds `supporter`; the transaction is sent (and paid) by `sender`.
    pub fn refund_as(&mut self, sender: &Keypair, supporter: &User, post: &Pubkey) -> TxResult {
        let creator = self.post(post).creator;
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::PublicRefundSupporter {}.data(),
            vouch::accounts::PublicRefundSupporter {
                supporter: supporter.key(),
                config: config_pda(),
                post: *post,
                creator_profile: profile_pda(&creator),
                contribution: contribution_pda(post, &supporter.key()),
                supporter_stats: supporter_stats_pda(&creator, &supporter.key()),
                vault: vault_pda(post),
                supporter_token: supporter.token,
                mint: self.mint,
                token_program: spl_token::ID,
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[sender])
    }

    pub fn refund(&mut self, supporter: &User, post: &Pubkey) -> TxResult {
        let sender = supporter.keypair.insecure_clone();
        self.refund_as(&sender, supporter, post)
    }

    pub fn cancel(&mut self, creator: &User, post: &Pubkey) -> TxResult {
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::CreatorCancelPost {}.data(),
            vouch::accounts::CreatorCancelPost {
                creator: creator.key(),
                profile: profile_pda(&creator.key()),
                post: *post,
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[&creator.keypair])
    }

    pub fn sync(&mut self, sender: &Keypair, post: &Pubkey) -> TxResult {
        let creator = self.post(post).creator;
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::PublicSyncPost {}.data(),
            vouch::accounts::PublicSyncPost {
                post: *post,
                creator_profile: profile_pda(&creator),
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[sender])
    }

    pub fn submit_proof(&mut self, creator: &User, post: &Pubkey) -> TxResult {
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::CreatorSubmitProof {
                proof_hash: [9u8; 32],
            }
            .data(),
            vouch::accounts::CreatorSubmitProof {
                creator: creator.key(),
                post: *post,
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[&creator.keypair])
    }

    pub fn approve(&mut self, supporter: &User, post: &Pubkey) -> TxResult {
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::SupporterApproveProof {}.data(),
            vouch::accounts::SupporterApproveProof {
                supporter: supporter.key(),
                post: *post,
                contribution: contribution_pda(post, &supporter.key()),
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[&supporter.keypair])
    }

    pub fn dispute(&mut self, supporter: &User, post: &Pubkey) -> TxResult {
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::SupporterDisputeProof {
                reason_hash: [4u8; 32],
            }
            .data(),
            vouch::accounts::SupporterDisputeProof {
                supporter: supporter.key(),
                post: *post,
                contribution: contribution_pda(post, &supporter.key()),
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[&supporter.keypair])
    }

    pub fn resolve(&mut self, arbiter: &Keypair, post: &Pubkey, creator_wins: bool) -> TxResult {
        let creator = self.post(post).creator;
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::ArbiterResolveDispute { creator_wins }.data(),
            vouch::accounts::ArbiterResolveDispute {
                arbiter: arbiter.pubkey(),
                config: config_pda(),
                post: *post,
                creator_profile: profile_pda(&creator),
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[arbiter])
    }

    pub fn add_option(&mut self, creator: &User, post: &Pubkey, label: &str) -> TxResult {
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::CreatorAddOption {
                label: label.to_string(),
            }
            .data(),
            vouch::accounts::CreatorAddOption {
                creator: creator.key(),
                post: *post,
                auction: auction_pda(post),
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[&creator.keypair])
    }

    /// Loads the real VRF program and its oracle queue (devnet snapshots) into the SVM.
    pub fn load_vrf(&mut self) {
        self.svm
            .add_program(VRF_PROGRAM_ID, include_bytes!("../fixtures/vrf_program.so"))
            .unwrap();
        self.svm
            .set_account(
                VRF_QUEUE,
                Account {
                    lamports: 209_755_079,
                    data: include_bytes!("../fixtures/vrf_queue.bin").to_vec(),
                    owner: VRF_PROGRAM_ID,
                    executable: false,
                    rent_epoch: 0,
                },
            )
            .unwrap();
    }

    /// Requests randomness. Needs [`Env::load_vrf`] first.
    pub fn spin(&mut self, creator: &User, post: &Pubkey) -> TxResult {
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::CreatorSpinWheel {}.data(),
            vouch::accounts::CreatorSpinWheel {
                creator: creator.key(),
                post: *post,
                auction: auction_pda(post),
                oracle_queue: VRF_QUEUE,
                slot_hashes: SLOT_HASHES,
                program_identity: program_identity_pda(),
                vrf_program: VRF_PROGRAM_ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[&creator.keypair])
    }

    fn vrf_callback_ix(&self, identity: &Pubkey, post: &Pubkey, randomness: [u8; 32]) -> Instruction {
        Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::VrfSettleAuction { randomness }.data(),
            vouch::accounts::VrfSettleAuction {
                vrf_program_identity: *identity,
                post: *post,
                auction: auction_pda(post),
            }
            .to_account_metas(None),
        )
    }

    /// Delivers randomness the way the VRF program does: signed by its identity PDA.
    pub fn deliver_randomness(&mut self, post: &Pubkey, randomness: [u8; 32]) -> TxResult {
        let identity = vrf_identity_pda();
        let ix = self.vrf_callback_ix(&identity, post, randomness);
        let payer = self.admin.insecure_clone();
        self.send_with_fake_signer(&[ix], &payer, &identity)
    }

    /// Tries to deliver randomness signed by an arbitrary keypair instead of the VRF identity.
    pub fn deliver_randomness_as(&mut self, signer: &Keypair, post: &Pubkey, randomness: [u8; 32]) -> TxResult {
        let ix = self.vrf_callback_ix(&signer.pubkey(), post, randomness);
        self.send(&[ix], &[signer])
    }

    pub fn settle_auction(&mut self, creator: &User, post: &Pubkey) -> TxResult {
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::CreatorSettleAuction {}.data(),
            vouch::accounts::CreatorSettleAuction {
                creator: creator.key(),
                post: *post,
                auction: auction_pda(post),
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[&creator.keypair])
    }

    pub fn tip(&mut self, supporter: &User, creator: &User, amount: u64) -> TxResult {
        let ix = Instruction::new_with_bytes(
            program_id(),
            &vouch::instruction::SupporterTipCreator { amount }.data(),
            vouch::accounts::SupporterTipCreator {
                supporter: supporter.key(),
                config: config_pda(),
                creator_profile: profile_pda(&creator.key()),
                creator_token: creator.token,
                supporter_token: supporter.token,
                supporter_stats: supporter_stats_pda(&creator.key(), &supporter.key()),
                mint: self.mint,
                token_program: spl_token::ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        self.send(&[ix], &[&supporter.keypair])
    }
}

// ---------------------------------------------------------------------------
// Assertions
// ---------------------------------------------------------------------------

/// Asserts that a transaction failed with the given program error.
#[track_caller]
pub fn assert_error(result: TxResult, expected: VouchError) {
    // Anchor numbers custom errors from 6000 in declaration order; `From` applies the offset.
    let code = u32::from(expected);
    match result {
        Ok(_) => panic!("expected error {code}, but the transaction succeeded"),
        Err(failure) => {
            let rendered = format!("{:?}", failure.err);
            assert!(
                rendered.contains(&format!("Custom({code})")),
                "expected error {code}, got {rendered}\n{}",
                failure.meta.logs.join("\n")
            );
        }
    }
}

/// Asserts that a transaction failed, for any reason (used for framework-level rejections).
#[track_caller]
pub fn assert_fails(result: TxResult) {
    assert!(result.is_err(), "expected the transaction to fail");
}

/// Unwraps a successful transaction, printing program logs on failure.
#[track_caller]
pub fn ok(result: TxResult) -> TransactionMetadata {
    match result {
        Ok(meta) => meta,
        Err(failure) => panic!(
            "transaction failed: {:?}\n{}",
            failure.err,
            failure.meta.logs.join("\n")
        ),
    }
}
