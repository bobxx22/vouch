use anchor_lang::prelude::*;

#[error_code]
pub enum VouchError {
    // -- access ------------------------------------------------------------
    #[msg("Only the program upgrade authority can initialize the config")]
    NotUpgradeAuthority,
    #[msg("Only the config admin can do this")]
    NotAdmin,
    #[msg("Only the arbiter can resolve a dispute")]
    NotArbiter,
    #[msg("Only the post creator can do this")]
    NotCreator,
    #[msg("The program is paused: new posts and contributions are disabled")]
    Paused,

    // -- input validation --------------------------------------------------
    #[msg("Username must be 3-20 characters of a-z, 0-9 or underscore")]
    InvalidUsername,
    #[msg("Title must be 1-80 bytes")]
    InvalidTitle,
    #[msg("Amount is below the minimum")]
    AmountTooSmall,
    #[msg("Goal must be greater than zero")]
    InvalidGoal,
    #[msg("Deadline must be between one minute and 180 days from now")]
    InvalidDeadline,
    #[msg("Bond must be at least 10% of the goal")]
    BondTooSmall,
    #[msg("Review period is out of range")]
    InvalidReviewPeriod,
    #[msg("Delivery period is out of range")]
    InvalidDeliveryPeriod,
    #[msg("Token account does not match the configured mint or expected owner")]
    InvalidTokenAccount,

    // -- post lifecycle ----------------------------------------------------
    #[msg("This instruction does not apply to this kind of post")]
    WrongPostKind,
    #[msg("The post is not open for contributions")]
    PostNotActive,
    #[msg("The post is not in a state that allows this action")]
    InvalidPostStatus,
    #[msg("You cannot back your own post")]
    SelfContribution,
    #[msg("Nothing to claim")]
    NothingToClaim,
    #[msg("The goal has not been reached yet")]
    GoalNotReached,
    #[msg("Refunds are not available for this post")]
    RefundNotAvailable,
    #[msg("The post can no longer be cancelled")]
    CannotCancel,

    // -- promise -----------------------------------------------------------
    #[msg("The promise is not waiting for a proof")]
    ProofNotExpected,
    #[msg("The promise is not under review")]
    NotInReview,
    #[msg("You already approved this proof")]
    AlreadyApproved,
    #[msg("Only supporters of this post can vote")]
    NotASupporter,
    #[msg("The promise is not disputed")]
    NotDisputed,

    // -- auction -----------------------------------------------------------
    #[msg("An auction needs at least two options unless viewers can add their own")]
    NotEnoughOptions,
    #[msg("An auction can have at most 16 options")]
    TooManyOptions,
    #[msg("Option label must be 1-32 bytes")]
    InvalidOptionLabel,
    #[msg("An option with this label already exists")]
    DuplicateOption,
    #[msg("Unknown option index")]
    InvalidOptionIndex,
    #[msg("Pick an option to back in an auction")]
    OptionRequired,
    #[msg("Options only exist on auctions")]
    OptionNotExpected,
    #[msg("Viewers cannot add options to this auction")]
    ViewerOptionsDisabled,
    #[msg("Auction account does not belong to this post")]
    AuctionMismatch,
    #[msg("At least two options need backing before the wheel can spin")]
    NotEnoughBackedOptions,
    #[msg("This auction mode does not use the wheel")]
    WheelNotUsed,
    #[msg("This auction needs the wheel: request a spin instead")]
    WheelRequired,
    #[msg("A spin was requested recently, wait before asking again")]
    SpinInProgress,
    #[msg("The auction is not waiting for randomness")]
    NotSpinning,

    // -- faucet ------------------------------------------------------------
    #[msg("The faucet is disabled")]
    FaucetDisabled,
    #[msg("Faucet cooldown has not passed yet")]
    FaucetCooldown,

    // -- math --------------------------------------------------------------
    #[msg("Arithmetic overflow")]
    MathOverflow,
}
