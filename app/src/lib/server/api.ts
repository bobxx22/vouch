import "server-only";

import { type Address, isAddress } from "@solana/kit";
import { unstable_rethrow } from "next/navigation";
import type { ZodType } from "zod";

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

/** Wraps a handler so that failures become JSON error responses instead of stack traces. */
export function route<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args: Args) => {
    try {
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
