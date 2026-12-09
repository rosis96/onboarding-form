"use client";

import Link from "next/link";
import { Archive, ChevronLeft, ExternalLink, UserRound } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/app/status-badge";
import type { ClientDetail } from "@/components/clients/types";
import { formatDate, initials } from "@/lib/format";

/** Returns a safe http(s) URL for a user-entered website, or null. */
export function safeWebsiteUrl(website: string | null | undefined): string | null {
  if (!website) return null;
  const trimmed = website.trim();
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function MiniProgress({ label, value }: { label: string; value: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(value ?? 0)));
  return (
    <div className="min-w-0 flex-1 space-y-1.5 sm:min-w-36">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums">{pct}%</span>
      </div>
      <Progress value={pct} aria-label={`${label} progress`} />
    </div>
  );
}

export function WorkspaceHeader({ client }: { client: ClientDetail }) {
  const website = safeWebsiteUrl(client.website);
  const archived = client.status === "archived" || !!client.archived_at || !!client.deleted_at;

  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/admin/clients"
        className="inline-flex w-fit items-center gap-1 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ChevronLeft className="size-4" aria-hidden />
        All clients
      </Link>

      {archived ? (
        <Alert role="status">
          <Archive aria-hidden />
          <AlertTitle>This client is archived</AlertTitle>
          <AlertDescription>
            Archived {client.archived_at ? `on ${formatDate(client.archived_at)}` : ""}. Access links are revoked and the client cannot submit
            forms. Restore the client to resume work.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-4 rounded-lg border bg-background p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div
            aria-hidden
            className="flex size-11 shrink-0 items-center justify-center rounded-lg border bg-secondary text-sm font-medium text-foreground"
          >
            {initials(client.company_name)}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="truncate text-xl font-medium tracking-tight">{client.company_name}</h1>
              <StatusBadge status={client.status} />
              {client.is_demo ? <StatusBadge status="demo" label="Demo" tone="info" /> : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span className="font-mono text-xs">{client.reference}</span>
              {website ? (
                <a
                  href={website}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex max-w-64 items-center gap-1 truncate rounded-sm underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="truncate">{client.website}</span>
                  <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              ) : null}
              <span className="inline-flex items-center gap-1">
                <UserRound className="size-3.5" aria-hidden />
                <span className="sr-only">Account manager:</span>
                {client.account_manager?.name ?? "No account manager"}
              </span>
              {client.target_launch_date ? <span>Target launch {formatDate(client.target_launch_date)}</span> : null}
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row lg:w-auto lg:shrink-0">
          <MiniProgress label="Onboarding" value={client.onboarding_progress} />
          <MiniProgress label="Infrastructure" value={client.infrastructure_progress} />
          <MiniProgress label="Readiness" value={client.readiness_progress} />
        </div>
      </div>
    </div>
  );
}

export function WorkspaceHeaderSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <span className="sr-only">Loading client…</span>
      <Skeleton className="h-4 w-24" />
      <div className="flex flex-col gap-4 rounded-lg border p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <Skeleton className="size-11 rounded-lg" />
          <div className="space-y-2">
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-4 w-72" />
          </div>
        </div>
        <div className="flex gap-3">
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-8 w-36" />
        </div>
      </div>
      <Skeleton className="h-9 w-full" />
    </div>
  );
}
