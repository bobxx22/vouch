import { fail, route } from "@/lib/server/api";
import { searchPeople } from "@/lib/server/profiles";
import { SEARCH_MAX_CHARS } from "@/lib/shared/search";

/** People by `@username` or display name: `?q=<words>`. */
export const GET = route(async (request: Request) => {
  const search = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (Array.from(search).length > SEARCH_MAX_CHARS) fail(400, "Search is too long.");
  return Response.json({ people: await searchPeople(search) });
});
