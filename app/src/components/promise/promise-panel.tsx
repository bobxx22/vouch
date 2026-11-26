"use client";

/* eslint-disable @next/next/no-img-element */
import { address as toAddress } from "@solana/kit";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import { BadgeCheck, Check, FileUp, ShieldAlert, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Countdown, inputClass } from "@/components/ui/misc";
import { Progress } from "@/components/ui/progress";
import { Sheet } from "@/components/ui/sheet";
import { api, ApiClientError, uploadFile } from "@/lib/client/api";
import { formatDateTime, formatUsd, handleOf, percentOf } from "@/lib/client/format";
import { useEnsureSession, useTx } from "@/lib/client/hooks";
import { prepareMedia } from "@/lib/client/media";
import { fromHex, sha256OfBlob, toHex } from "@/lib/shared/content";
import { formatWindow, SHORT_REVIEW_SECS } from "@/lib/shared/rules";
import type { PostDto } from "@/lib/shared/types";
import { approveProof, disputeProof, resolveDispute, submitProof } from "@/lib/solana/actions";

type Props = {
  post: PostDto;
  isCreator: boolean;
  isArbiter: boolean;
  /** The viewer's own contribution, if any. */
  contribution: { amount: string; approved: boolean } | null;
};

type StepState = "done" | "current" | "todo" | "failed";

/**
 * Everything specific to a promise: where it stands, the proof, the vote, the dispute.
 * The steps mirror the program's state machine one to one.
 */
export function PromisePanel({ post, isCreator, isArbiter, contribution }: Props) {
  const tx = useTx();
  const ensureSession = useEnsureSession();
  const queryClient = useQueryClient();
  const [proofOpen, setProofOpen] = useState(false);
  const [disputeOpen, setDisputeOpen] = useState(false);

  const postAddress = toAddress(post.address);
  const invalidate = [["post", post.address], ["feed"], ["support"]];
  const hasProof = post.proofTs > 0;
  const funded = BigInt(post.raisedAmount) >= BigInt(post.goalAmount);
  const approvedPercent = percentOf(post.approveAmount, post.raisedAmount);

  const proof = useQuery({
    queryKey: ["proof", post.address, post.proofTs],
    queryFn: () => api.proof(post.address),
    enabled: hasProof,
    select: (data) => data.proof,
  });
  const notes = useQuery({
    queryKey: ["dispute-notes", post.address, post.disputeTs],
    queryFn: () => api.disputeNotes(post.address),
    enabled: post.status === "disputed" || post.disputeTs > 0,
    select: (data) => data.notes,
  });

  // ---- steps -----------------------------------------------------------------

  const status = post.status;
  const broken = status === "failed" && post.bondSlashed;
  const unfunded = (status === "failed" && !post.bondSlashed && !hasProof) || status === "cancelled";

  const steps: { title: string; line: React.ReactNode; state: StepState }[] = [
    {
      title: "Funding",
      state: status === "active" ? "current" : unfunded ? "failed" : "done",
      line:
        status === "active" ? (
          <>
            {formatUsd(post.raisedAmount)} of {formatUsd(post.goalAmount)}. Closes in{" "}
            <Countdown to={post.deadlineTs} />.
            {funded ? " The goal is reached, so the creator can already deliver." : ""}
          </>
        ) : unfunded ? (
          status === "cancelled" ? (
            "Cancelled by the creator before the goal was reached. Supporters take their money back."
          ) : (
            "The goal was not reached. Supporters take their money back; the bond returns to the creator."
          )
        ) : (
          `Funded with ${formatUsd(post.raisedAmount)}.`
        ),
    },
    {
      title: "Delivery",
      state:
        status === "delivering"
          ? "current"
          : broken && !hasProof
            ? "failed"
            : hasProof
              ? "done"
              : "todo",
      line:
        status === "delivering" ? (
          <>
            The creator must submit a proof within <Countdown to={post.deliverByTs} endedLabel="no time" />.
            Missing it breaks the promise.
          </>
        ) : broken && !hasProof ? (
          "No proof arrived in time. The promise is broken."
        ) : hasProof ? (
          `Proof submitted ${formatDateTime(post.proofTs)}.`
        ) : (
          `Proof is due by ${formatDateTime(post.deliverByTs)}.`
        ),
    },
    {
      title: "Review",
      state:
        status === "inReview" || status === "disputed"
          ? "current"
          : broken && hasProof
            ? "failed"
            : status === "succeeded" || status === "paid"
              ? "done"
              : "todo",
      line:
        status === "inReview" ? (
          <>
            Supporters check the proof. Silence approves it in <Countdown to={post.reviewDeadlineTs} />.
          </>
        ) : status === "disputed" ? (
          "A supporter disputed the proof. The payout is frozen until the arbiter decides."
        ) : broken && hasProof ? (
          "The arbiter ruled that the promise was not kept."
        ) : status === "succeeded" || status === "paid" ? (
          "The proof was accepted."
        ) : (
          <>
            Once the proof is in, supporters get{" "}
            <span className="font-semibold text-ink">{formatWindow(post.reviewSecs)}</span> to approve
            or dispute it. Silence counts as approval.
            {post.reviewSecs < SHORT_REVIEW_SECS && status !== "failed" && status !== "cancelled" ? (
              <span className="mt-1 block text-warn">
                That is a short window: check the proof as soon as it arrives.
              </span>
            ) : null}
          </>
        ),
    },
    {
      title: "Payout",
      state: status === "paid" ? "done" : status === "succeeded" ? "current" : broken ? "failed" : "todo",
      line:
        status === "paid"
          ? `${formatUsd(post.claimedAmount)} paid out and the bond returned.`
          : status === "succeeded"
            ? `The creator can claim ${formatUsd(post.raisedAmount)} plus the ${formatUsd(post.bondAmount)} bond.`
            : broken
              ? `Supporters take their money back and split the ${formatUsd(post.bondAmount)} bond.`
              : "Released to the creator once the proof is accepted.",
    },
  ];

  // ---- actions ---------------------------------------------------------------

  const approve = () =>
    tx.send((signer) => approveProof(signer, postAddress), {
      pending: "Approving proof…",
      success: "Proof approved",
      invalidate,
    });

  const resolve = (creatorWins: boolean) =>
    tx.send(
      (signer) =>
        resolveDispute(signer, { address: postAddress, creator: toAddress(post.creator) }, creatorWins),
      {
        pending: "Recording the ruling…",
        success: creatorWins ? "Ruled for the creator" : "Ruled for the supporters",
        invalidate,
      },
    );

  const canVote = status === "inReview" && Boolean(contribution) && !isCreator;

  return (
    <section aria-label="Promise" className="border border-line bg-section">
      <div className="p-5 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="display text-2xl">The promise</h2>
          <p className="text-[13px] text-muted">
            Bond:{" "}
            <span className="nums font-semibold text-ink">{formatUsd(post.bondAmount)}</span>{" "}
            {post.bondSlashed
              ? "(goes to supporters)"
              : post.bondReturned
                ? "(returned to the creator)"
                : `locked by ${handleOf(post.author)}`}
          </p>
        </div>

        <ol className="mt-5 flex flex-col">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-4">
              <div className="flex flex-col items-center">
                <span
                  className={clsx(
                    "slant flex size-8 shrink-0 items-center justify-center text-[13px] font-bold [--slant-h:2rem]",
                    step.state === "done" && "bg-green text-black",
                    step.state === "current" && "bg-white text-black",
                    step.state === "todo" && "bg-white/12 text-muted",
                    step.state === "failed" && "bg-danger text-black",
                  )}
                >
                  {step.state === "done" ? <Check className="size-4" aria-hidden /> : index + 1}
                </span>
                {index < steps.length - 1 ? <span className="w-px flex-1 bg-line" aria-hidden /> : null}
              </div>
              <div className="min-w-0 pb-6">
                <h3 className={clsx("font-bold", step.state === "todo" && "text-muted")}>
                  {step.title}
                  {step.state === "current" ? <span className="sr-only"> (current step)</span> : null}
                </h3>
                <p className="mt-1 text-[14px] leading-relaxed text-muted">{step.line}</p>
              </div>
            </li>
          ))}
        </ol>

        {isCreator && (status === "delivering" || (status === "active" && funded)) ? (
          <div className="border-t border-line pt-5">
            <Button size="lg" icon={<FileUp className="size-4" aria-hidden />} onClick={() => setProofOpen(true)}>
              Submit proof
            </Button>
            <p className="mt-3 text-[13px] leading-snug text-muted">
              Upload what shows the work is done. Its SHA-256 goes on-chain, so the file cannot be
              swapped later. Submitting closes funding and starts the review.
            </p>
          </div>
        ) : null}
      </div>

      {hasProof ? (
        <div className="border-t border-line p-5 md:p-6">
          <h3 className="font-bold">Proof</h3>
          {proof.data?.note ? (
            <p className="mt-2 text-[15px] leading-relaxed wrap-anywhere whitespace-pre-line">{proof.data.note}</p>
          ) : null}
          {proof.data?.url ? (
            proof.data.contentType?.startsWith("image/") ? (
              <a href={proof.data.url} target="_blank" rel="noopener noreferrer" className="mt-3 block max-w-md">
                <img src={proof.data.url} alt="Proof submitted by the creator" className="w-full border border-line" />
              </a>
            ) : proof.data.contentType?.startsWith("video/") ? (
              <video src={proof.data.url} controls playsInline className="mt-3 w-full max-w-md border border-line" />
            ) : (
              <a
                href={proof.data.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-block font-semibold underline underline-offset-4"
              >
                Open the proof file
              </a>
            )
          ) : null}
          <dl className="mt-4 text-[13px]">
            <dt className="text-muted">SHA-256 stored on-chain</dt>
            <dd className="mt-1 font-mono break-all">{post.proofHash}</dd>
          </dl>
          {proof.data ? <VerifyProof proof={proof.data} onChainHash={post.proofHash} /> : null}

          {status === "inReview" || status === "disputed" ? (
            <div className="mt-6">
              <div className="flex items-end justify-between gap-3 text-[13px]">
                <span className="text-muted">Approved by amount</span>
                <span className="stat text-lg">{Math.floor(approvedPercent)}%</span>
              </div>
              <Progress className="mt-2" percent={approvedPercent} tone="green" label="Approved by amount" />
              <p className="mt-3 text-[13px] leading-relaxed text-muted">
                Everyone approves: paid at once. A majority approves: paid after half of the review
                window. Nobody objects: paid when the window ends. One dispute freezes the payout for
                the arbiter.
              </p>
            </div>
          ) : null}

          {canVote ? (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {contribution?.approved ? (
                <p className="flex items-center gap-2 text-[14px] font-semibold text-green">
                  <Check className="size-4" aria-hidden /> You approved this proof
                </p>
              ) : (
                <Button loading={tx.pending} onClick={approve}>
                  Approve proof
                </Button>
              )}
              <Button
                variant="ghost"
                icon={<ShieldAlert className="size-4" aria-hidden />}
                onClick={() => setDisputeOpen(true)}
              >
                Dispute
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {notes.data && notes.data.length > 0 ? (
        <div className="border-t border-line p-5 md:p-6">
          <h3 className="font-bold">Dispute</h3>
          <ul className="mt-3 flex flex-col gap-4">
            {notes.data.map((note) => (
              <li key={note.reasonHash} className="flex gap-3">
                <Avatar author={note.author} size={32} />
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold">{handleOf(note.author)}</p>
                  <p className="mt-1 text-[15px] leading-relaxed wrap-anywhere whitespace-pre-line">{note.reason}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {isArbiter && status === "disputed" ? (
        <div className="border-t border-line p-5 md:p-6">
          <h3 className="font-bold">Your ruling as arbiter</h3>
          <p className="mt-1 max-w-xl text-[14px] leading-relaxed text-muted">
            Compare the proof with what was promised. Ruling for the supporters refunds them and
            splits the creator&apos;s {formatUsd(post.bondAmount)} bond between them. This cannot be undone.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button loading={tx.pending} onClick={() => resolve(true)}>
              Promise kept: pay the creator
            </Button>
            <Button variant="danger" loading={tx.pending} onClick={() => resolve(false)}>
              Promise broken: refund supporters
            </Button>
          </div>
        </div>
      ) : null}

      <ProofSheet
        open={proofOpen}
        onOpenChange={setProofOpen}
        post={post}
        ensureSession={ensureSession}
        onDone={() => void queryClient.invalidateQueries({ queryKey: ["proof", post.address] })}
      />
      <DisputeSheet open={disputeOpen} onOpenChange={setDisputeOpen} post={post} ensureSession={ensureSession} />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Verify the proof file against the on-chain hash
// ---------------------------------------------------------------------------

function VerifyProof({
  proof,
  onChainHash,
}: {
  proof: { note: string | null; url: string | null; sha256: string };
  onChainHash: string;
}) {
  const [result, setResult] = useState<"idle" | "checking" | "match" | "mismatch" | "error">("idle");

  const verify = async () => {
    setResult("checking");
    try {
      let hash: string;
      if (proof.url) {
        const response = await fetch(proof.url);
        if (!response.ok) throw new Error("download failed");
        hash = toHex(await sha256OfBlob(await response.blob()));
      } else {
        hash = toHex(await sha256OfBlob(new Blob([proof.note ?? ""])));
      }
      setResult(hash === onChainHash ? "match" : "mismatch");
    } catch {
      setResult("error");
    }
  };

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <Button variant="secondary" size="sm" loading={result === "checking"} onClick={verify}>
        {proof.url ? "Check the file against this hash" : "Check the note against this hash"}
      </Button>
      {result === "match" ? (
        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-green" role="status">
          <BadgeCheck className="size-4" aria-hidden />{" "}
          {proof.url
            ? "Matches: this is the file the creator committed to"
            : "Matches: this is the text the creator committed to"}
        </span>
      ) : result === "mismatch" ? (
        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-danger" role="status">
          <TriangleAlert className="size-4" aria-hidden /> Does not match the on-chain hash
        </span>
      ) : result === "error" ? (
        <span className="text-[13px] text-warn" role="status">
          The file could not be downloaded. Try again.
        </span>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------------------

function ProofSheet({
  open,
  onOpenChange,
  post,
  ensureSession,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  post: PostDto;
  ensureSession: () => Promise<boolean>;
  onDone: () => void;
}) {
  const tx = useTx();
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const submit = async () => {
    if (!file && !note.trim()) return;
    setBusy(true);
    try {
      if (!(await ensureSession())) return;
      let mediaKey: string | undefined;
      let hash: Uint8Array;
      if (file) {
        // Pictures are resized before upload; hash exactly the bytes that get stored.
        const blob = file.type.startsWith("image/") ? (await prepareMedia(file)).blob : file;
        hash = await sha256OfBlob(blob);
        mediaKey = (await uploadFile(blob, "public")).key;
      } else {
        hash = await sha256OfBlob(new Blob([note.trim()]));
      }
      await api.saveProof(post.address, { mediaKey, note: note.trim() || undefined, sha256: toHex(hash) });
      const signature = await tx.send((signer) => submitProof(signer, toAddress(post.address), hash), {
        pending: "Submitting proof…",
        success: "Proof submitted",
        successDescription: "The review window is open",
        invalidate: [["post", post.address], ["feed"]],
      });
      if (signature) {
        onDone();
        onOpenChange(false);
      }
    } catch (error) {
      toast.error("Proof not submitted", {
        description: error instanceof ApiClientError ? error.message : "Something went wrong. Try again.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Submit proof"
      description="Show your supporters the promise is kept. The file's SHA-256 is written on-chain."
      footer={
        <Button full size="lg" loading={busy || tx.pending} disabled={!file && !note.trim()} onClick={submit}>
          Submit proof
        </Button>
      }
    >
      <Button variant="secondary" icon={<FileUp className="size-4" aria-hidden />} onClick={() => input.current?.click()}>
        {file ? "Choose another file" : "Choose a file"}
      </Button>
      {file ? <p className="mt-2 truncate text-[13px] text-muted">{file.name}</p> : null}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,application/pdf"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
      />
      <label htmlFor="proof-note" className="mt-5 mb-2 block text-[13px] font-semibold">
        Note
      </label>
      <textarea
        id="proof-note"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        rows={4}
        maxLength={1000}
        placeholder="What did you deliver, and where can supporters see it?"
        className={clsx(inputClass, "resize-y")}
      />
    </Sheet>
  );
}

function DisputeSheet({
  open,
  onOpenChange,
  post,
  ensureSession,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  post: PostDto;
  ensureSession: () => Promise<boolean>;
}) {
  const tx = useTx();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (reason.trim().length < 10) return;
    setBusy(true);
    try {
      if (!(await ensureSession())) return;
      const { reasonHash } = await api.saveDisputeNote(post.address, reason.trim());
      const signature = await tx.send(
        (signer) => disputeProof(signer, toAddress(post.address), fromHex(reasonHash)),
        {
          pending: "Opening dispute…",
          success: "Dispute opened",
          successDescription: "The payout is frozen until the arbiter decides",
          invalidate: [["post", post.address], ["feed"], ["dispute-notes", post.address]],
        },
      );
      if (signature) onOpenChange(false);
    } catch (error) {
      toast.error("Dispute not opened", {
        description: error instanceof ApiClientError ? error.message : "Something went wrong. Try again.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Dispute this proof"
      description="Use this when the proof does not show what was promised. It freezes the payout, and the arbiter decides between you and the creator."
      footer={
        <Button full size="lg" variant="danger" loading={busy || tx.pending} disabled={reason.trim().length < 10} onClick={submit}>
          Open dispute
        </Button>
      }
    >
      <label htmlFor="dispute-reason" className="mb-2 block text-[13px] font-semibold">
        What is wrong with the proof?
      </label>
      <textarea
        id="dispute-reason"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        rows={5}
        maxLength={1000}
        className={clsx(inputClass, "resize-y")}
      />
      <p className="mt-2 text-[13px] leading-snug text-muted">
        At least 10 characters. Your explanation is public; its hash is recorded with the dispute.
      </p>
    </Sheet>
  );
}
