import { assertNotCrossSite, fail, requireWallet, route } from "@/lib/server/api";
import { isModerator, listReports } from "@/lib/server/curation";

/** Every report, for the moderator (the admin or arbiter wallet of the program's config). */
export const GET = route(async (request: Request) => {
  assertNotCrossSite(request);
  const wallet = await requireWallet();
  if (!(await isModerator(wallet))) fail(403, "Only the moderator can see reports.");
  return Response.json({ reports: await listReports() });
});
