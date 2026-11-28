import { z } from "zod";

import {
  assertSameOrigin,
  fail,
  parseAddress,
  readBody,
  requireWallet,
  later,
  route,
} from "@/lib/server/api";

import { assertOpen } from "@/lib/server/accounts";
import { blockedBy, hasBlocked } from "@/lib/server/blocks";
import { getPost } from "@/lib/server/chain";
import { getSessionWallet } from "@/lib/server/session";
import { query, queryOne } from "@/lib/server/db";
import { loadAuthors } from "@/lib/server/mappers";
import { notifyComment } from "@/lib/server/notifications";
import { broadcast } from "@/lib/server/realtime";
import { CHANNELS } from "@/lib/shared/realtime";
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
    const [rows, hidden] = await Promise.all([
      query<CommentRow>(
        "select id, post, wallet, body, created_at from comments where post = $1 order by created_at desc limit 100",
        [post],
      ),
      // Comments by people the viewer blocked are not shown to the viewer.
      getSessionWallet().then(blockedBy),
    ]);
    return Response.json({ comments: await toDtos(rows.filter((row) => !hidden.has(row.wallet))) });
  },
);

const Body = z.object({ body: z.string().trim().min(1).max(500) });

export const POST = route(
  async (request: Request, ctx: RouteContext<"/api/posts/[address]/comments">) => {
    assertSameOrigin(request);
    const wallet = await requireWallet();
    await assertOpen(wallet);
    const post = parseAddress((await ctx.params).address, "post address");
    const { body } = await readBody(request, Body);
    const creator = (await getPost(post))?.post.creator;
    if (creator && (await hasBlocked(creator, wallet))) {
      fail(403, "You can't comment on this post.");
    }
    const recent = await queryOne<{ total: number | string }>(
      "select count(*) as total from comments where wallet = $1 and created_at > now() - interval '10 minutes'",
      [wallet],
    );
    if (Number(recent?.total ?? 0) >= 20) fail(429, "You are commenting very fast. Take a short break.");
    const rows = await query<CommentRow>(
      "insert into comments (post, wallet, body) values ($1, $2, $3) returning id, post, wallet, body, created_at",
      [post, wallet, body],
    );
    // The creator hears about it after the answer has gone out.
    later(() =>
      Promise.all([
        notifyComment(wallet, post, String(rows[0]!.id), body),
        broadcast([{ channel: CHANNELS.post(post), event: "comment" }]),
      ]),
    );
    return Response.json({ comment: (await toDtos(rows))[0] });
  },
);

/** Deletes one of the signed-in wallet's own comments: `?id=<comment>`. */
export const DELETE = route(
  async (request: Request, ctx: RouteContext<"/api/posts/[address]/comments">) => {
    assertSameOrigin(request);
    const wallet = await requireWallet();
    const post = parseAddress((await ctx.params).address, "post address");
    const id = new URL(request.url).searchParams.get("id") ?? "";
    if (!/^\d{1,18}$/.test(id)) fail(400, "Invalid comment.");
    const removed = await query(
      "delete from comments where id = $1 and post = $2 and wallet = $3 returning id",
      [id, post, wallet],
    );
    if (removed.length === 0) fail(404, "Not found.");
    return Response.json({ ok: true });
  },
);
