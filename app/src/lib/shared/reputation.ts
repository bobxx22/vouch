/**
 * The two reputation figures of a profile, computed from the counters the Vouch program keeps
 * in the creator's `Profile` account. Nothing here is stored by the app: the program writes
 * the counters (once per post, when its outcome is final) and anyone can recompute these.
 *
 * - Reliability: promises kept out of promises judged. A promise is judged when its payout
 *   happens (kept) or its bond is slashed (broken); open ones do not count either way. With
 *   nothing judged yet the profile is "New", which says more than a 0% would.
 * - Track record: campaigns that reached their end with money paid out: asks that paid out,
 *   promises kept, wheel auctions held.
 */

export type ProfileCounters = {
  asksFunded: number;
  promisesKept: number;
  promisesBroken: number;
  auctionsHeld: number;
};

export type Reliability = {
  kept: number;
  judged: number;
  /** Whole percent, or `null` while no promise has been judged ("New"). */
  percent: number | null;
};

export function reliabilityOf(profile: ProfileCounters): Reliability {
  const judged = profile.promisesKept + profile.promisesBroken;
  return {
    kept: profile.promisesKept,
    judged,
    percent: judged === 0 ? null : Math.round((profile.promisesKept / judged) * 100),
  };
}

export type TrackRecord = {
  total: number;
  asks: number;
  promises: number;
  auctions: number;
};

export function trackRecordOf(profile: ProfileCounters): TrackRecord {
  return {
    total: profile.asksFunded + profile.promisesKept + profile.auctionsHeld,
    asks: profile.asksFunded,
    promises: profile.promisesKept,
    auctions: profile.auctionsHeld,
  };
}
