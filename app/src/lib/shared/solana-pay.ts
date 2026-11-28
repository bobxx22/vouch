/**
 * Solana Pay transaction requests (https://docs.solanapay.com/spec#specification-transaction-request).
 *
 * A QR code holds `solana:<link>`, where the link is an https URL. A wallet that scans it sends
 * GET to the link for a label and an icon, then POST `{ "account": "<wallet>" }` and receives
 * `{ "transaction": "<base64>", "message": "..." }` to sign. The Blink endpoints of the app
 * already answer exactly that, so the same URL serves Blinks and Solana Pay.
 *
 * The link carries query parameters, so it is percent-encoded as the specification asks.
 */
export function solanaPayUrl(endpoint: string, params: Record<string, string>): string {
  const query = new URLSearchParams(params).toString();
  const link = query ? `${endpoint}?${query}` : endpoint;
  return `solana:${encodeURIComponent(link)}`;
}

/** The https link inside a `solana:` URL, for checks and tests. */
export function linkOf(solanaPay: string): string | null {
  if (!solanaPay.startsWith("solana:")) return null;
  const link = decodeURIComponent(solanaPay.slice("solana:".length));
  return /^https?:\/\//.test(link) ? link : null;
}
