"use client";

import { CheckCircle2Icon, LinkIcon, SaveIcon, ShieldAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Branding } from "@/lib/forms/public-types";

export function BrandMark({ branding }: { branding: Branding | null | undefined }) {
  const name = branding?.company_name || "Revcadence";
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {branding?.has_logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- served by the API, size unknown
        <img src="/api/v1/branding/logo" alt={name} className="h-7 w-auto max-w-32 object-contain" />
      ) : (
        <span className="truncate text-sm font-medium">{name}</span>
      )}
    </div>
  );
}

/** Centred card used for every non-form state (invalid link, expired session, saved, submitted…). */
export function StatusScreen({
  branding,
  icon,
  title,
  children,
  actions,
}: {
  branding?: Branding | null;
  icon?: React.ReactNode;
  title: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-svh flex-col bg-secondary/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
          <BrandMark branding={branding} />
        </div>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 py-12 sm:py-20">
        <div className="w-full max-w-md space-y-4 rounded-xl border bg-background p-6 sm:p-8">
          {icon ? <div className="flex size-10 items-center justify-center rounded-full bg-secondary">{icon}</div> : null}
          <h1 className="text-xl font-medium" tabIndex={-1} id="status-heading">
            {title}
          </h1>
          <div className="space-y-3 text-sm text-muted-foreground">{children}</div>
          {actions ? <div className="flex flex-wrap gap-2 pt-2">{actions}</div> : null}
        </div>
      </main>
    </div>
  );
}

export function ContactLine({ branding }: { branding?: Branding | null }) {
  return branding?.contact_email ? (
    <p>
      Need help? Email{" "}
      <a className="font-medium text-foreground underline underline-offset-2" href={`mailto:${branding.contact_email}`}>
        {branding.contact_email}
      </a>
      .
    </p>
  ) : (
    <p>Need help? Contact your account manager.</p>
  );
}

export function LinkProblemScreen({ title, message, branding }: { title: string; message: string; branding?: Branding | null }) {
  return (
    <StatusScreen branding={branding} icon={<LinkIcon className="size-5 text-muted-foreground" aria-hidden />} title={title}>
      <p>{message}</p>
      <ContactLine branding={branding} />
    </StatusScreen>
  );
}

export function SessionExpiredScreen({ branding }: { branding?: Branding | null }) {
  return (
    <StatusScreen branding={branding} icon={<ShieldAlertIcon className="size-5 text-muted-foreground" aria-hidden />} title="Your session has ended">
      <p>For your security, form sessions expire after a period of inactivity or when a link is replaced.</p>
      <p>
        To continue, open the secure link from your email again. Your saved answers will be waiting for you.
      </p>
      <ContactLine branding={branding} />
    </StatusScreen>
  );
}

export function SavedExitScreen({ branding, savedAt }: { branding?: Branding | null; savedAt: string | null }) {
  return (
    <StatusScreen branding={branding} icon={<SaveIcon className="size-5 text-success" aria-hidden />} title="Your progress is saved">
      <p>
        Everything you entered{savedAt ? ` (last saved ${new Date(savedAt).toLocaleString()})` : ""} has been saved securely.
      </p>
      <p>You can return at any time using the same link from your email and pick up where you left off.</p>
      <p>You can now close this window.</p>
    </StatusScreen>
  );
}

export function ConfirmationScreen({
  branding,
  title,
  message,
  nextFormUrl,
}: {
  branding?: Branding | null;
  title: string;
  message: string;
  nextFormUrl: string | null;
}) {
  return (
    <StatusScreen
      branding={branding}
      icon={<CheckCircle2Icon className="size-5 text-success" aria-hidden />}
      title={title}
      actions={
        nextFormUrl ? (
          <Button asChild>
            <a href={nextFormUrl} rel="noreferrer">
              Continue to the next form
            </a>
          </Button>
        ) : null
      }
    >
      <p className="whitespace-pre-line">{message}</p>
      {nextFormUrl ? <p>Your next form is ready. You can start it now or later from the link in your email.</p> : null}
    </StatusScreen>
  );
}

export function LoadingScreen() {
  return (
    <div className="min-h-svh" aria-busy="true">
      <span className="sr-only" role="status">
        Loading your form…
      </span>
      <div className="h-14 border-b" />
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-8 lg:grid-cols-[15rem_1fr]">
        <div className="hidden space-y-2 lg:block">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
        <div className="mx-auto w-full max-w-[640px] space-y-6">
          <Skeleton className="h-7 w-2/3" />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-9 w-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
