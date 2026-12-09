"use client";

import { AlertCircleIcon, CheckIcon, CloudOffIcon, LockIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { AutosaveStatus } from "@/lib/forms/autosave";

function time(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function AutosaveIndicator({ status, onRetry }: { status: AutosaveStatus; onRetry: () => void }) {
  let content: React.ReactNode;
  switch (status.state) {
    case "saving":
    case "pending":
      content = (
        <>
          <Spinner className="size-3.5" />
          Saving…
        </>
      );
      break;
    case "saved":
    case "idle":
      content = status.savedAt ? (
        <>
          <CheckIcon className="size-3.5 text-success" aria-hidden />
          Saved · {time(status.savedAt)}
        </>
      ) : (
        <>Changes save automatically</>
      );
      break;
    case "offline":
      content = (
        <>
          <CloudOffIcon className="size-3.5 text-warning" aria-hidden />
          Offline – changes will retry
        </>
      );
      break;
    case "conflict":
      content = (
        <>
          <AlertCircleIcon className="size-3.5 text-warning" aria-hidden />
          Updated elsewhere
        </>
      );
      break;
    case "locked":
      content = (
        <>
          <LockIcon className="size-3.5" aria-hidden />
          Locked
        </>
      );
      break;
    default:
      content = (
        <>
          <AlertCircleIcon className="size-3.5 text-destructive" aria-hidden />
          <span className="max-w-48 truncate" title={status.message}>
            {status.message ? "Not saved" : "Unable to save"}
          </span>
        </>
      );
  }
  return (
    <div className="flex items-center gap-1.5">
      <p role="status" aria-live="polite" className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
        {content}
      </p>
      {status.retryable && (status.state === "offline" || status.state === "error") ? (
        <Button type="button" variant="ghost" size="xs" onClick={onRetry}>
          Retry now
        </Button>
      ) : null}
    </div>
  );
}
