import { Badge } from "@/components/ui/badge";
import { humanize } from "@/lib/format";
import { cn } from "@/lib/utils";

export type Tone = "neutral" | "info" | "success" | "warning" | "error";

const TONE_CLASSES: Record<Tone, string> = {
  neutral: "bg-secondary text-muted-foreground border-border",
  info: "bg-info/10 text-info border-info/20",
  success: "bg-success/10 text-success border-success/20",
  warning: "bg-warning/10 text-warning border-warning/25",
  error: "bg-destructive/10 text-destructive border-destructive/20",
};

const STATUS_TONES: Record<string, Tone> = {
  // client / form lifecycle
  not_started: "neutral",
  in_progress: "info",
  onboarding_in_progress: "info",
  infrastructure_in_progress: "info",
  submitted: "info",
  onboarding_submitted: "info",
  infrastructure_submitted: "info",
  awaiting_review: "warning",
  changes_requested: "warning",
  approved: "success",
  ready_for_launch: "success",
  active: "success",
  paused: "neutral",
  archived: "neutral",
  // generic
  pending: "warning",
  pending_scan: "warning",
  open: "warning",
  responded: "info",
  resolved: "success",
  cancelled: "neutral",
  complete: "success",
  completed: "success",
  incomplete: "warning",
  blocked: "error",
  not_applicable: "neutral",
  rejected: "error",
  failed: "error",
  error: "error",
  expired: "neutral",
  revoked: "neutral",
  used: "neutral",
  clean: "success",
  quarantined: "error",
  scan_failed: "error",
  connected: "success",
  disconnected: "neutral",
  needs_attention: "warning",
  queued: "neutral",
  processing: "info",
  inactive: "neutral",
  invited: "info",
};

export function toneFor(status: string | null | undefined): Tone {
  return (status && STATUS_TONES[status]) || "neutral";
}

export function StatusBadge({
  status,
  label,
  tone,
  className,
}: {
  status: string | null | undefined;
  label?: string;
  tone?: Tone;
  className?: string;
}) {
  const t = tone ?? toneFor(status);
  return (
    <Badge variant="outline" className={cn("rounded-md font-normal", TONE_CLASSES[t], className)}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {label ?? humanize(status)}
    </Badge>
  );
}
