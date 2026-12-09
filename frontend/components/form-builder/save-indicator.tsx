"use client";

import { CircleCheck, CloudOff, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { formatDateTime } from "@/lib/format";

export type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "invalid" | "error" | "conflict";

export function SaveIndicator({
  status,
  dirty,
  savedAt,
  hasDraft,
  blockingCount,
  error,
  onRetry,
  onReload,
}: {
  status: SaveStatus;
  dirty: boolean;
  savedAt: Date | null;
  hasDraft: boolean;
  blockingCount: number;
  error: string | null;
  onRetry: () => void;
  onReload: () => void;
}) {
  let content: React.ReactNode;
  if (status === "conflict") {
    content = (
      <span className="flex flex-wrap items-center gap-2 text-destructive">
        <TriangleAlert className="size-4" aria-hidden />
        {error ?? "Another administrator saved this draft."} Autosave is paused.
        <Button size="xs" variant="outline" onClick={onReload}>
          Reload draft
        </Button>
      </span>
    );
  } else if (status === "saving") {
    content = (
      <span className="flex items-center gap-2 text-muted-foreground">
        <Spinner className="size-3.5" />
        Saving draft…
      </span>
    );
  } else if (dirty && blockingCount > 0) {
    content = (
      <span className="flex items-center gap-2 text-warning">
        <TriangleAlert className="size-4" aria-hidden />
        Not saved: fix {blockingCount} problem{blockingCount === 1 ? "" : "s"} listed below
      </span>
    );
  } else if (status === "error" && dirty) {
    content = (
      <span className="flex flex-wrap items-center gap-2 text-destructive">
        <CloudOff className="size-4" aria-hidden />
        Not saved: {error ?? "the draft could not be saved."}
        <Button size="xs" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      </span>
    );
  } else if (dirty) {
    content = <span className="text-muted-foreground">Unsaved changes…</span>;
  } else if (savedAt) {
    content = (
      <span className="flex items-center gap-2 text-muted-foreground">
        <CircleCheck className="size-4 text-success" aria-hidden />
        Draft saved {formatDateTime(savedAt)}
      </span>
    );
  } else {
    content = (
      <span className="text-muted-foreground">
        {hasDraft ? "Draft saved. Changes save automatically." : "No unpublished changes. Edits create a new draft automatically."}
      </span>
    );
  }
  return (
    <div className="text-sm" role="status" aria-live="polite">
      {content}
    </div>
  );
}
