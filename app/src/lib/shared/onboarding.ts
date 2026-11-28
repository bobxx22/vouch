/**
 * The "Try Vouch in 30 seconds" checklist: for each on-chain step, the signature of the
 * transaction that did it (an empty string when the step is done but no single transaction
 * stands for it), or `null` while it is not done.
 */
export type OnboardingDto = {
  back: string | null;
  wheel: string | null;
  tip: string | null;
  unlock: string | null;
};

export const ONBOARDING_STEPS = ["back", "wheel", "tip", "unlock"] as const;
