/** Why a post may be reported. The first is the default choice. */
export const REPORT_REASONS = ["scam", "spam", "inappropriate", "impersonation", "other"] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

/** Longest note a reporter may add. */
export const REPORT_NOTE_MAX = 500;
