import { z } from "zod";

import { assertSameOrigin, parseAddress, readBody, requireWallet, route } from "@/lib/server/api";
import { query } from "@/lib/server/db";
import { loadAuthors } from "@/lib/server/mappers";
import type { CommentDto } from "@/lib/shared/types";

type CommentRow = {
  id: string | number;
  post: string;
  wallet: string;
  body: string;
  created_at: string | Date;
};

async function toDtos(rows: CommentRow[]): Promise<CommentDto[]> {
  const authors = await loadAuthors(rows.map((row) => row.wallet));
  return rows.map((row) => ({
    id: String(row.id),
    post: row.post,
    body: row.body,
    createdAt: new Date(row.created_at).toISOString(),
    author: authors.get(row.wallet)!,
  }));
}

export const GET = route(
  async (_request: Request, ctx: RouteContext<"/api/posts/[address]/comments">) => {
    const post = parseAddress((await ctx.params).address, "post address");
    const rows = await query<CommentRow>(
      "select id, post, wallet, body, created_at from comments where post = $1 order by created_at desc limit 100",
      [post],
    );
    return Response.json({ comments: await toDtos(rows) });
  },
);

const Body = z.object({ body: z.string().trim().min(1).max(500) });

export const POST = route(
  async (request: Request, ctx: RouteContext<"/api/posts/[address]/comments">) => {
    assertSameOrigin(request);
    const wallet = await requireWallet();
    const post = parseAddress((await ctx.params).address, "post address");
    const { body } = await readBody(request, Body);
    const rows = await query<CommentRow>(
      "insert into comments (post, wallet, body) values ($1, $2, $3) returning id, post, wallet, body, created_at",
      [post, wallet, body],
    );
    return Response.json({ comment: (await toDtos(rows))[0] });
  },
);
