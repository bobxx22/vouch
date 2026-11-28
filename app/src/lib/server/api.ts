import "server-only";

import { type Address, isAddress } from "@solana/kit";
import { unstable_rethrow } from "next/navigation";
import { after } from "next/server";
import type { ZodType } from "zod";

import { allow, clientKey } from "./rate-limit";
import { getSessionWallet } from "./session";

/**
 * Small helpers shared by the route handlers: typed failures, session checks, body parsing.
 */

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function fail(status: number, message: string): never {
  throw new ApiFailure(status, message);
}

/**
 * Requests one network address may make to the JSON API per window. Many of these routes read
 * program accounts through the keyed RPC, so a script must not be able to run them in a tight
 * loop. The ceiling is far above what a venue full of people produces (a page polls a few
 * times a minute).
 */
const API_CALLS_PER_WINDOW = 12_000;
const API_WINDOW_MS = 5 * 60 * 1000;

/**
 * Wraps a handler so that failures become JSON error responses instead of stack traces, and
 * applies the coarse per-address request limit.
 */
export function route<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args: Args) => {
    try {
      const request = args[0];
      if (request instanceof Request) {
        const client = clientKey(request);
        if (client && !allow("api", client, API_CALLS_PER_WINDOW, API_WINDOW_MS)) {
          return Response.json(
            { error: "Too many requests. Slow down and try again in a few minutes." },
            { status: 429, headers: { "retry-after": "60" } },
          );
        }
      }
      return await handler(...args);
    } catch (error) {
      // The framework signals "this route is dynamic" by throwing; that must pass through.
      unstable_rethrow(error);
      if (error instanceof ApiFailure) {
        return Response.json({ error: error.message }, { status: error.status });
      }
      console.error(error);
      return Response.json({ error: "Something went wrong on our side." }, { status: 500 });
    }
  };
}

/** The signed-in wallet, or a 401. */
export async function requireWallet(): Promise<Address> {
  const wallet = await getSessionWallet();
  if (!wallet) fail(401, "Sign in with your wallet first.");
  return wallet;
}

export function parseAddress(value: string | null | undefined, what = "address"): Address {
  if (!value || !isAddress(value)) fail(400, `Invalid ${what}.`);
  return value;
}

export async function readBody<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    fail(400, "Expected a JSON body.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    fail(400, issue ? `${issue.path.join(".") || "body"}: ${issue.message}` : "Invalid request.");
  }
  return parsed.data;
}

/**
 * Cookie sessions are sent by the browser automatically, so state-changing requests must come
 * from our own pages. Browsers always send `Origin` on cross-site POSTs.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  let originHost: string | undefined;
  try {
    originHost = new URL(origin).host;
  } catch {
    // `Origin: null` (sandboxed frames, local files) and anything unparsable is not us.
  }
  if (host && originHost !== host) fail(403, "Cross-site request blocked.");
}

/**
 * For reads that hand out personal data. Another site could never read the answer, but a link
 * or a hidden frame there should not even be able to make the browser ask for it. Browsers
 * label every request with where it came from; a request the person typed themselves
 * ("none") is their own.
 */
export function assertNotCrossSite(request: Request): void {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") fail(403, "Cross-site request blocked.");
}

/**
 * Work that should not hold up the answer (notifications): run after the response has gone
 * out. Outside a request (scripts, tests that call a handler directly) it simply starts now.
 * Its failures are swallowed: they must never turn a successful request into an error.
 */
export function later(work: () => Promise<unknown>): void {
  const run = () => work().catch((error: unknown) => console.error("[later]", error));
  try {
    after(run);
  } catch {
    void run();
  }
}
