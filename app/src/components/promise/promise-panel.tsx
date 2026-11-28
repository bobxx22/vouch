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
import { SafeText } from "@/components/ui/sensitive";
import { api, uploadFile } from "@/lib/client/api";
import { apiErrorMessage } from "@/lib/client/errors";
import { formatDateTime, formatSpan, formatUsd, handleOf, percentOf } from "@/lib/client/format";
import { useEnsureSession, useTx } from "@/lib/client/hooks";
import { useT } from "@/lib/client/i18n";
import { prepareMedia } from "@/lib/client/media";
import { fromHex, sha256OfBlob, toHex } from "@/lib/shared/content";
import { SHORT_REVIEW_SECS } from "@/lib/shared/rules";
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
  const t = useT();
  const s = t.promise.steps;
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
      title: s.funding,
      state: status === "active" ? "current" : unfunded ? "failed" : "done",
      line:
        status === "active"
          ? s.fundingActive(
              formatUsd(post.raisedAmount),
              formatUsd(post.goalAmount),
              <Countdown to={post.deadlineTs} />,
              funded,
            )
          : unfunded
            ? status === "cancelled"
              ? s.cancelled
              : s.notReached
            : s.fundedWith(formatUsd(post.raisedAmount)),
    },
    {
      title: s.delivery,
      state:
        status === "delivering"
          ? "current"
          : broken && !hasProof
            ? "failed"
            : hasProof
              ? "done"
              : "todo",
      line:
        status === "delivering"
          ? s.deliveryActive(<Countdown to={post.deliverByTs} endedLabel={s.noTime} />)
          : broken && !hasProof
            ? s.noProof
            : hasProof
              ? s.proofSubmitted(formatDateTime(post.proofTs))
              : s.proofDue(formatDateTime(post.deliverByTs)),
    },
    {
      title: s.review,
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
          s.reviewActive(<Countdown to={post.reviewDeadlineTs} />)
        ) : status === "disputed" ? (
          s.disputed
        ) : broken && hasProof ? (
          s.ruledBroken
        ) : status === "succeeded" || status === "paid" ? (
          s.accepted
        ) : (
          <>
            {s.reviewAhead(
              <span className="font-medium text-ink">{formatSpan(post.reviewSecs)}</span>,
            )}
            {post.reviewSecs < SHORT_REVIEW_SECS && status !== "failed" && status !== "cancelled" ? (
              <span className="mt-1 block text-warn">{s.shortWindow}</span>
            ) : null}
          </>
        ),
    },
    {
      title: s.payout,
      state: status === "paid" ? "done" : status === "succeeded" ? "current" : broken ? "failed" : "todo",
      line:
        status === "paid"
          ? s.paid(formatUsd(post.claimedAmount))
          : status === "succeeded"
            ? s.claimable(formatUsd(post.raisedAmount), formatUsd(post.bondAmount))
            : broken
              ? s.brokenPayout(formatUsd(post.bondAmount))
              : s.payoutAhead,
    },
  ];

  // ---- actions ---------------------------------------------------------------

  const approve = () =>
    tx.send((signer) => approveProof(signer, postAddress), {
      pending: t.promise.approving,
      success: t.promise.approvedToast,
      invalidate,
    });

  const resolve = (creatorWins: boolean) =>
    tx.send(
      (signer) =>
        resolveDispute(signer, { address: postAddress, creator: toAddress(post.creator) }, creatorWins),
      {
        pending: t.promise.recordingRuling,
        success: creatorWins ? t.promise.ruledForCreator : t.promise.ruledForSupporters,
        invalidate,
      },
    );

  const canVote = status === "inReview" && Boolean(contribution) && !isCreator;

  return (
    <section aria-label={t.promise.aria} className="overflow-hidden rounded-2xl border border-line bg-section">
      <div className="p-5 md:p-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="display text-[26px]">{t.promise.title}</h2>
          <p className="text-[13px] text-muted">
            {t.promise.bond}{" "}
            <span className="nums font-medium text-ink">{formatUsd(post.bondAmount)}</span>{" "}
            {post.bondSlashed
              ? t.promise.bondToSupporters
              : post.bondReturned
                ? t.promise.bondReturned
                : t.promise.bondLockedBy(handleOf(post.author))}
          </p>
        </div>

        <ol className="mt-6 flex flex-col">
          {steps.map((step, index) => (
            <li key={index} className="flex gap-4">
              <div className="flex flex-col items-center">
                <span
                  className={clsx(
                    // A round marker per step. Only the step in progress is filled; what is
                    // done is a quiet green tick, what is ahead an outline.
                    "flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-[12px] font-medium",
                    step.state === "done" && "bg-green/15 text-green",
                    step.state === "current" && "bg-white text-black",
                    step.state === "todo" && "border border-line-strong text-faint",
                    step.state === "failed" && "bg-danger/15 text-danger",
                  )}
                >
                  {step.state === "done" ? <Check className="size-3.5" aria-hidden /> : index + 1}
                </span>
                {index < steps.length - 1 ? <span className="w-px flex-1 bg-line" aria-hidden /> : null}
              </div>
              <div className="min-w-0 pb-6">
                <h3 className={clsx("font-medium", step.state === "todo" && "text-muted")}>
                  {step.title}
                  {step.state === "current" ? <span className="sr-only">{t.promise.currentStep}</span> : null}
                </h3>
                <p className="mt-1 text-[14px] leading-relaxed text-muted">{step.line}</p>
              </div>
            </li>
          ))}
        </ol>

        {isCreator && (status === "delivering" || (status === "active" && funded)) ? (
          <div className="border-t border-line pt-5">
            <Button size="lg" icon={<FileUp className="size-4" aria-hidden />} onClick={() => setProofOpen(true)}>
              {t.promise.submitProof}
            </Button>
            <p className="mt-3 text-[13px] leading-snug text-muted">{t.promise.submitHint}</p>
          </div>
        ) : null}
      </div>

      {hasProof ? (
        <div className="border-t border-line p-5 md:p-7">
          <h3 className="eyebrow text-faint">{t.promise.proof}</h3>
          {proof.data?.note ? (
            <p className="mt-2 text-[15px] leading-relaxed wrap-anywhere whitespace-pre-line">
              <SafeText text={proof.data.note} />
            </p>
          ) : null}
          {proof.data?.url ? (
            proof.data.contentType?.startsWith("image/") ? (
              <a href={proof.data.url} target="_blank" rel="noopener noreferrer" className="mt-3 block max-w-md">
                <img
                  src={proof.data.url}
                  alt={t.promise.proofImageAlt}
                  className="w-full rounded-xl border border-line"
                />
              </a>
            ) : proof.data.contentType?.startsWith("video/") ? (
              <video
                src={proof.data.url}
                controls
                playsInline
                className="mt-3 w-full max-w-md rounded-xl border border-line"
              />
            ) : (
              <a
                href={proof.data.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-block rounded-sm font-medium underline decoration-line-strong underline-offset-4 hover:decoration-white"
              >
                {t.promise.openProofFile}
              </a>
            )
          ) : null}
          <dl className="mt-5 text-[13px]">
            <dt className="eyebrow text-faint">{t.promise.hashLabel}</dt>
            <dd className="mt-2 font-mono break-all text-ink/90">{post.proofHash}</dd>
          </dl>
          {proof.data ? <VerifyProof proof={proof.data} onChainHash={post.proofHash} /> : null}

          {status === "inReview" || status === "disputed" ? (
            <div className="mt-6">
              <div className="flex items-end justify-between gap-3 text-[13px]">
                <span className="text-muted">{t.promise.approvedByAmount}</span>
                <span className="stat text-lg">{Math.floor(approvedPercent)}%</span>
              </div>
              <Progress className="mt-2.5" percent={approvedPercent} tone="green" label={t.promise.approvedByAmount} />
              <p className="mt-3 text-[13px] leading-relaxed text-muted">{t.promise.reviewRule}</p>
            </div>
          ) : null}

          {canVote ? (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {contribution?.approved ? (
                <p className="flex items-center gap-2 text-[14px] font-medium text-green">
                  <Check className="size-4" aria-hidden /> {t.promise.youApproved}
                </p>
              ) : (
                <Button loading={tx.pending} onClick={approve}>
                  {t.promise.approve}
                </Button>
              )}
              <Button
                variant="ghost"
                icon={<ShieldAlert className="size-4" aria-hidden />}
                onClick={() => setDisputeOpen(true)}
              >
                {t.promise.dispute}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {notes.data && notes.data.length > 0 ? (
        <div className="border-t border-line p-5 md:p-7">
          <h3 className="eyebrow text-faint">{t.promise.disputeHeading}</h3>
          <ul className="mt-3 flex flex-col gap-4">
            {notes.data.map((note) => (
              <li key={note.reasonHash} className="flex gap-3">
                <Avatar author={note.author} size={32} />
                <div className="min-w-0">
                  <p className="text-[13px] font-medium">{handleOf(note.author)}</p>
                  <p className="mt-1 text-[15px] leading-relaxed wrap-anywhere whitespace-pre-line">
                    <SafeText text={note.reason} />
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {isArbiter && status === "disputed" ? (
        <div className="border-t border-line p-5 md:p-7">
          <h3 className="text-[17px] font-medium">{t.promise.rulingTitle}</h3>
          <p className="mt-1 max-w-xl text-[14px] leading-relaxed text-muted">
            {t.promise.rulingBody(formatUsd(post.bondAmount))}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button loading={tx.pending} onClick={() => resolve(true)}>
              {t.promise.ruleKept}
            </Button>
            <Button variant="danger-quiet" loading={tx.pending} onClick={() => resolve(false)}>
              {t.promise.ruleBroken}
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
  const t = useT();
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
        {proof.url ? t.promise.checkFile : t.promise.checkNote}
      </Button>
      {result === "match" ? (
        <span className="flex items-center gap-1.5 text-[13px] font-medium text-green" role="status">
          <BadgeCheck className="size-4" aria-hidden />{" "}
          {proof.url ? t.promise.matchesFile : t.promise.matchesNote}
        </span>
      ) : result === "mismatch" ? (
        <span className="flex items-center gap-1.5 text-[13px] font-medium text-danger" role="status">
          <TriangleAlert className="size-4" aria-hidden /> {t.promise.mismatch}
        </span>
      ) : result === "error" ? (
        <span className="text-[13px] text-warn" role="status">
          {t.promise.downloadFailed}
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
  const t = useT();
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
        pending: t.promise.submitting,
        success: t.promise.submitted,
        successDescription: t.promise.reviewOpen,
        invalidate: [["post", post.address], ["feed"]],
      });
      if (signature) {
        onDone();
        onOpenChange(false);
      }
    } catch (error) {
      toast.error(t.promise.notSubmitted, {
        description: apiErrorMessage(error, t.common.somethingWrong),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t.promise.submitProof}
      description={t.promise.proofSheetBody}
      footer={
        <Button full size="lg" loading={busy || tx.pending} disabled={!file && !note.trim()} onClick={submit}>
          {t.promise.submitProof}
        </Button>
      }
    >
      <Button variant="secondary" icon={<FileUp className="size-4" aria-hidden />} onClick={() => input.current?.click()}>
        {file ? t.promise.chooseAnother : t.promise.chooseFile}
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
      <label htmlFor="proof-note" className="mt-5 mb-2 block text-[13px] font-medium">
        {t.promise.note}
      </label>
      <textarea
        id="proof-note"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        rows={4}
        maxLength={1000}
        placeholder={t.promise.notePlaceholder}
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
  const t = useT();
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
          pending: t.promise.openingDispute,
          success: t.promise.disputeOpened,
          successDescription: t.promise.payoutFrozen,
          invalidate: [["post", post.address], ["feed"], ["dispute-notes", post.address]],
        },
      );
      if (signature) onOpenChange(false);
    } catch (error) {
      toast.error(t.promise.disputeFailed, {
        description: apiErrorMessage(error, t.common.somethingWrong),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t.promise.disputeTitle}
      description={t.promise.disputeBody}
      footer={
        <Button full size="lg" variant="danger" loading={busy || tx.pending} disabled={reason.trim().length < 10} onClick={submit}>
          {t.promise.openDispute}
        </Button>
      }
    >
      <label htmlFor="dispute-reason" className="mb-2 block text-[13px] font-medium">
        {t.promise.disputeLabel}
      </label>
      <textarea
        id="dispute-reason"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        rows={5}
        maxLength={1000}
        className={clsx(inputClass, "resize-y")}
      />
      <p className="mt-2 text-[13px] leading-snug text-muted">{t.promise.disputeHint}</p>
    </Sheet>
  );
}
