import { route } from "@/lib/server/api";
import { issueChallenge } from "@/lib/server/session";

/** Starts a wallet sign-in: returns the fields of the message the wallet must sign. */
export const GET = route(async () => Response.json(await issueChallenge()));
