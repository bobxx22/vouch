import { ACTION_HEADERS } from "@/lib/server/actions";

/**
 * Tells Blink clients which pages of this site have a Solana Action behind them: a link to a
 * post or a profile can then be unfurled into buttons wherever it is posted.
 */
const RULES = {
  rules: [
    { pathPattern: "/p/*", apiPath: "/api/actions/contribute/*" },
    { pathPattern: "/u/*", apiPath: "/api/actions/tip/*" },
    { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
  ],
};

export async function GET(): Promise<Response> {
  return new Response(JSON.stringify(RULES), { headers: ACTION_HEADERS });
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: ACTION_HEADERS });
}
