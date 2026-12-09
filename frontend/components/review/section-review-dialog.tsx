"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { api, errorMessage } from "@/lib/api";
import type { SectionReview, SectionReviewStatus } from "@/components/clients/types";

const OPTIONS: { value: SectionReviewStatus; label: string; hint: string }[] = [
  { value: "reviewed", label: "Reviewed", hint: "Checked by the team; no decision yet." },
  { value: "approved", label: "Approved", hint: "The answers in this section are accepted." },
  { value: "flagged", label: "Needs changes", hint: "Something is incomplete or needs follow-up." },
  { value: "pending", label: "Pending", hint: "Reset to not reviewed." },
];

export function SectionReviewDialog({
  submissionId,
  sectionKey,
  sectionTitle,
  review,
  canApprove,
  disabledReason,
  onDone,
}: {
  submissionId: string | null;
  sectionKey: string;
  sectionTitle: string;
  review: SectionReview | undefined;
  canApprove: boolean;
  disabledReason: string | null;
  onDone: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<SectionReviewStatus>(review?.status ?? "reviewed");
  const [comment, setComment] = useState(review?.comment ?? "");
  const [pending, setPending] = useState(false);
  const commentId = `review-comment-${sectionKey}`;

  const openChange = (v: boolean) => {
    if (v) {
      setStatus(review?.status && review.status !== "pending" ? review.status : "reviewed");
      setComment(review?.comment ?? "");
    }
    setOpen(v);
  };

  const save = async () => {
    if (!submissionId) return;
    setPending(true);
    try {
      await api.post(`/submissions/${submissionId}/reviews`, { section_key: sectionKey, status, comment: comment.trim() || null });
      await onDone();
      toast.success(`Section marked as ${OPTIONS.find((o) => o.value === status)?.label.toLowerCase()}.`);
      setOpen(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPending(false);
    }
  };

  if (disabledReason || !submissionId) {
    return (
      <Button type="button" size="sm" variant="outline" disabled title={disabledReason ?? undefined} aria-describedby={`${commentId}-reason`}>
        Review section
        <span id={`${commentId}-reason`} className="sr-only">
          {disabledReason}
        </span>
      </Button>
    );
  }

  return (
    <Dialog open={open} onOpenChange={openChange}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline">
          Review section
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Review “{sectionTitle}”</DialogTitle>
          <DialogDescription>Record the review status for this section. The client does not see section reviews.</DialogDescription>
        </DialogHeader>
        <RadioGroup value={status} onValueChange={(v) => setStatus(v as SectionReviewStatus)} aria-label="Review status">
          {OPTIONS.map((o) => {
            const disabled = o.value === "approved" && !canApprove;
            const id = `review-${sectionKey}-${o.value}`;
            return (
              <div key={o.value} className="flex items-start gap-3 rounded-md border p-2.5">
                <RadioGroupItem id={id} value={o.value} disabled={disabled} className="mt-0.5" />
                <Label htmlFor={id} className="flex flex-col items-start gap-0.5 font-normal">
                  <span className="font-medium">{o.label}</span>
                  <span className="text-xs text-muted-foreground">
                    {disabled ? "Requires the submissions.approve permission." : o.hint}
                  </span>
                </Label>
              </div>
            );
          })}
        </RadioGroup>
        <div className="space-y-1.5">
          <Label htmlFor={commentId}>Internal comment (optional)</Label>
          <Textarea id={commentId} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={5000} rows={3} />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button type="button" onClick={save} disabled={pending}>
            {pending ? <Spinner /> : null}
            Save review
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
