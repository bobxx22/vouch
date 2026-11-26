/**
 * Sign-In With Solana message, shared by the browser (which asks the wallet to sign it) and
 * the server (which rebuilds the exact same text and checks the signature against it).
 *
 * Because the server reconstructs the message from its own nonce and its own domain, it never
 * has to parse what the wallet signed: any difference simply fails verification.
 */

export type SignInFields = {
  /** Host the user is signing in to, e.g. `vouch.example`. */
  domain: string;
  /** Wallet address claiming the session. */
  address: string;
  /** Origin of the app. */
  uri: string;
  nonce: string;
  /** ISO 8601 timestamp. */
  issuedAt: string;
};

export const SIGN_IN_STATEMENT =
  "Sign in to Vouch. This proves you own this wallet. It is free and sends no transaction.";

export function buildSignInMessage(fields: SignInFields): string {
  return [
    `${fields.domain} wants you to sign in with your Solana account:`,
    fields.address,
    "",
    SIGN_IN_STATEMENT,
    "",
    `URI: ${fields.uri}`,
    "Version: 1",
    "Chain ID: devnet",
    `Nonce: ${fields.nonce}`,
    `Issued At: ${fields.issuedAt}`,
  ].join("\n");
}
