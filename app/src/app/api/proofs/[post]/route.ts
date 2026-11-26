import { z } from "zod";

import {
  assertSameOrigin,
  fail,
  parseAddress,
  readBody,
  requireWallet,
  route,
} from "@/lib/server/api";
import { getPost } from "@/lib/server/chain";
import { query, queryOne } from "@/lib/server/db";
import { getMediaRow } from "@/lib/server/media";
import { isValidKey, publicUrl } from "@/lib/server/storage";
import { toHex } from "@/lib/shared/content";

type ProofRow = {
  post: string;
  creator: string;
  media_key: string | null;
  note: string | null;
  sha256: string;
  created_at: string | Date;
};

/**
 * The proof a creator published for a promise. Proofs are public on purpose: supporters,
 * the arbiter and anyone else can download the file, hash it and compare the result with
 * `proof_hash` in the post account.
 */
export const GET = route(async (_request: Request, ctx: RouteContext<"/api/proofs/[post]">) => {
  const post = parseAddress((await ctx.params).post, "post address");
  const row = await queryOne<ProofRow>("select * from proofs where post = $1", [post]);
  if (!row) return Response.json({ proof: null });
  const media = row.media_key ? await getMediaRow(row.media_key) : undefined;
  return Response.json({
    proof: {
      note: row.note,
      sha256: row.sha256,
      url: row.media_key ? publicUrl(row.media_key) : null,
      contentType: media?.content_type ?? null,
      createdAt: new Date(row.created_at).toISOString(),
    },
  });
});

const Body = z.object({
  mediaKey: z.string().refine(isValidKey, "invalid media key").optional(),
  note: z.string().trim().max(1000).optional(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

/** Stores the proof file reference before the creator commits its hash on-chain. */
export const POST = route(async (request: Request, ctx: RouteContext<"/api/proofs/[post]">) => {
  assertSameOrigin(request);
  const creator = await requireWallet();
  const post = parseAddress((await ctx.params).post, "post address");
  const body = await readBody(request, Body);

  const entry = await getPost(post);
  if (!entry || entry.post.creator !== creator) fail(403, "Only the creator can publish a proof.");
  if (!body.mediaKey && !body.note) fail(400, "Attach a file or write a note.");
  // After the creator committed a hash on-chain, the proof on file cannot be swapped for
  // another one: only the file with exactly that hash is accepted.
  const committed = toHex(entry.post.proofHash);
  if (/[1-9a-f]/.test(committed) && committed !== body.sha256) {
    fail(409, "A proof for this promise is already committed on-chain.");
  }
  if (body.mediaKey) {
    const media = await getMediaRow(body.mediaKey);
    if (!media || media.owner !== creator || media.visibility !== "public") {
      fail(400, "Unknown proof file.");
    }
  }

  await query(
    `insert into proofs (post, creator, media_key, note, sha256) values ($1, $2, $3, $4, $5)
     on conflict (post) do update set
       media_key = excluded.media_key, note = excluded.note, sha256 = excluded.sha256, created_at = now()`,
    [post, creator, body.mediaKey ?? null, body.note ?? null, body.sha256],
  );
  return Response.json({ ok: true });
});
