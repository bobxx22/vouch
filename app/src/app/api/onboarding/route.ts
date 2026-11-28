import { parseAddress, route } from "@/lib/server/api";
import { onboardingOf } from "@/lib/server/onboarding";

/**
 * Which steps of the first-visit checklist a wallet has done, read from its confirmed
 * transactions and its on-chain support. Public chain data, so no session is needed.
 */
export const GET = route(async (request: Request) => {
  const wallet = parseAddress(new URL(request.url).searchParams.get("wallet"), "wallet");
  return Response.json(await onboardingOf(wallet), { headers: { "cache-control": "no-store" } });
});
