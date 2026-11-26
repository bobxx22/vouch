import { createHash } from "node:crypto";

import { z } from "zod";

import {
  assertSameOrigin,
  fail,
  parseAddress,
  readBody,
  requireWallet,
  route,
} from "@/lib/server/api";
import { getContribution } from "@/lib/server/chain";
import { query } from "@/lib/server/db";
import { loadAuthors } from "@/lib/server/mappers";

type NoteRow = {
  supporter: string;
  reason: string;
  reason_hash: string;
  created_at: string | Date;
};

/** Explanations supporters gave when disputing a promise; the arbiter reads these. */
export const GET = route(async (_request: Request, ctx: RouteContext<"/api/disputes/[post]">) => {
  const post = parseAddress((await ctx.params).post, "post address");
  const rows = await query<NoteRow>(
    "select supporter, reason, reason_hash, created_at from dispute_notes where post = $1 order by created_at asc",
    [post],
  );
  const authors = await loadAuthors(rows.map((row) => row.supporter));
  return Response.json({
    notes: rows.map((row) => ({
      reason: row.reason,
      reasonHash: row.reason_hash,
      createdAt: new Date(row.created_at).toISOString(),
      author: authors.get(row.supporter)!,
    })),
  });
});

const Body = z.object({ reason: z.string().trim().min(10).max(1000) });

/**
 * Stores the reason for a dispute and returns its SHA-256, which the supporter's dispute
 * transaction then emits on-chain. Only wallets with a contribution to the post may write.
 */
export const POST = route(async (request: Request, ctx: RouteContext<"/api/disputes/[post]">) => {
  assertSameOrigin(request);
  const supporter = await requireWallet();
  const post = parseAddress((await ctx.params).post, "post address");
  const { reason } = await readBody(request, Body);

  const contribution = await getContribution(post, supporter);
  if (!contribution || contribution.amount === 0n) {
    fail(403, "Only supporters of this post can dispute it.");
  }

  const reasonHash = createHash("sha256").update(reason, "utf8").digest("hex");
  await query(
    `insert into dispute_notes (post, supporter, reason, reason_hash) values ($1, $2, $3, $4)
     on conflict (post, supporter) do update set
       reason = excluded.reason, reason_hash = excluded.reason_hash, created_at = now()`,
    [post, supporter, reason, reasonHash],
  );
  return Response.json({ reasonHash });
});
