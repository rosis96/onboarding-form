"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CircleCheck, MessageCircleQuestion } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/app/status-badge";
import { QueryError, SkeletonCards, SkeletonRows } from "@/components/app/query-state";
import { useClient } from "@/components/clients/client-context";
import { ReadinessChecklist } from "@/components/clients/readiness-checklist";
import { OverviewQuickActions } from "@/components/clients/overview-quick-actions";
import type { ClientOverview } from "@/components/clients/types";
import { api, type Envelope } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, formatRelative, humanize } from "@/lib/format";
import type { FormKind } from "@/lib/types";

const COUNT_TILES: { key: string; label: string; tab: string; of?: string }[] = [
  { key: "contacts", label: "Contacts", tab: "contacts" },
  { key: "active_senders", label: "Approved senders", tab: "senders", of: "senders" },
  { key: "icps", label: "ICP profiles", tab: "icps" },
  { key: "services", label: "Services", tab: "services" },
  { key: "approved_case_studies", label: "Approved case studies", tab: "case-studies", of: "case_studies" },
  { key: "blocklist_entries", label: "Blocklist entries", tab: "blocklists" },
  { key: "calendar_connections", label: "Connected calendars", tab: "calendars" },
  { key: "files", label: "Documents", tab: "documents" },
];

function describeAction(action: string) {
  return humanize(action.replace(/\./g, " "));
}

function SectionCard({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-medium">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export default function ClientOverviewPage() {
  const { client, clientId } = useClient();
  const { can } = useAuth();
  const canSubmissions = can("submissions.view");

  const query = useQuery({
    queryKey: ["client", clientId, "overview"],
    queryFn: async () => (await api.get<Envelope<ClientOverview>>(`/clients/${clientId}/overview`)).data,
  });

  const archived = client.status === "archived" || !!client.archived_at;

  if (query.isPending) {
    return (
      <div className="space-y-6" aria-busy="true">
        <SkeletonCards count={2} />
        <SkeletonRows rows={6} />
      </div>
    );
  }
  if (query.isError) {
    return <QueryError error={query.error} onRetry={() => void query.refetch()} title="Could not load the overview" />;
  }

  const data = query.data;
  const visibleCounts = COUNT_TILES.filter((t) => data.counts[t.key] !== null && data.counts[t.key] !== undefined);
  const missingEntries = (Object.entries(data.missing_information) as [FormKind, ClientOverview["missing_information"][FormKind]][]).filter(
    ([, items]) => (items?.length ?? 0) > 0,
  );
  const blocklist = data.blocklist_by_category ? Object.entries(data.blocklist_by_category) : null;
  const assignments = client.assignments ?? [];

  return (
    <div className="space-y-6">
      <h2 className="sr-only">Overview</h2>

      {/* Form status */}
      <div className="grid gap-4 md:grid-cols-2">
        {data.forms.length === 0 ? (
          <p className="text-sm text-muted-foreground">No forms have been set up for this client.</p>
        ) : (
          data.forms.map((form) => (
            <Card key={form.id}>
              <CardHeader className="gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base font-medium">{humanize(form.kind)} form</CardTitle>
                  <StatusBadge status={form.status} />
                </div>
                <CardDescription>
                  {!form.is_enabled
                    ? "Disabled for this client"
                    : form.approved_at
                      ? `Approved ${formatDate(form.approved_at)}`
                      : form.submitted_at
                        ? `Submitted ${formatDate(form.submitted_at)}`
                        : form.status === "not_started"
                          ? "The client has not opened this form yet"
                          : `In progress${form.last_section_key ? ` · last section: ${humanize(form.last_section_key)}` : ""}`}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center gap-3">
                  <Progress value={form.progress} aria-label={`${form.kind} completion`} className="flex-1" />
                  <span className="text-sm tabular-nums">{form.progress}%</span>
                </div>
                {canSubmissions ? (
                  <Link
                    href={`/admin/clients/${clientId}/${form.kind}`}
                    className="inline-flex text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {form.status === "submitted" ? "Review submission" : "Open responses"}
                  </Link>
                ) : null}
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <ReadinessChecklist clientId={clientId} />

          <SectionCard title="Missing information" description="Required questions the client has not answered yet.">
            {missingEntries.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CircleCheck className="size-4 text-success" aria-hidden />
                All required questions are answered.
              </p>
            ) : (
              <div className="space-y-4">
                {missingEntries.map(([kind, items]) => (
                  <div key={kind} className="space-y-2">
                    <h3 className="text-sm font-medium">{humanize(kind)}</h3>
                    <ul className="space-y-1 text-sm">
                      {items!.map((m) => (
                        <li key={`${m.section}.${m.field}`} className="flex items-baseline gap-2">
                          <span aria-hidden className="text-muted-foreground">•</span>
                          {canSubmissions ? (
                            <Link
                              href={`/admin/clients/${clientId}/${kind}#field-${m.field}`}
                              className="underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                            >
                              {m.label}
                            </Link>
                          ) : (
                            <span>{m.label}</span>
                          )}
                          <span className="text-xs text-muted-foreground">{humanize(m.section)}</span>
                        </li>
                      ))}
                    </ul>
                    {items!.length >= 15 ? <p className="text-xs text-muted-foreground">Showing the first 15 missing questions.</p> : null}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard title="Recent activity">
            {data.recent_activity.length === 0 ? (
              <p className="text-sm text-muted-foreground">No activity recorded yet.</p>
            ) : (
              <ol className="space-y-3">
                {data.recent_activity.map((entry) => (
                  <li key={entry.id} className="flex flex-col gap-0.5 text-sm sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                    <span>
                      <span className="font-medium">{entry.actor_label ?? humanize(entry.actor_type)}</span>{" "}
                      <span className="text-muted-foreground">{describeAction(entry.action).toLowerCase()}</span>
                    </span>
                    <time dateTime={entry.created_at} title={formatDate(entry.created_at, "d MMM yyyy, HH:mm")} className="shrink-0 text-xs text-muted-foreground">
                      {formatRelative(entry.created_at)}
                    </time>
                  </li>
                ))}
              </ol>
            )}
            <Link
              href={`/admin/clients/${clientId}/activity`}
              className="mt-4 inline-flex text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              View all activity
            </Link>
          </SectionCard>
        </div>

        <div className="space-y-6">
          <OverviewQuickActions clientId={clientId} archived={archived} primaryEmail={client.primary_contact_email} />

          <SectionCard title="Needs attention">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="inline-flex items-center gap-2">
                  <MessageCircleQuestion className="size-4 text-muted-foreground" aria-hidden />
                  Pending clarifications
                </span>
                <span className="font-medium tabular-nums">{data.pending_clarifications}</span>
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Blocking items</h3>
                {data.blocking_items.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No blocking items open.</p>
                ) : (
                  <ul className="space-y-2">
                    {data.blocking_items.map((b) => (
                      <li key={b.key} className="flex gap-2 text-sm">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                        <span>
                          {b.label}
                          <span className="block text-xs text-muted-foreground">
                            {humanize(b.department ?? "general")}
                            {b.detail ? ` · ${b.detail}` : ""}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </SectionCard>

          {visibleCounts.length > 0 ? (
            <SectionCard title="Client data">
              <ul className="grid grid-cols-2 gap-2">
                {visibleCounts.map((t) => (
                  <li key={t.key}>
                    <Link
                      href={`/admin/clients/${clientId}/${t.tab}`}
                      className="block rounded-lg border p-3 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="block text-lg font-medium tabular-nums">
                        {data.counts[t.key]}
                        {t.of && data.counts[t.of] !== null && data.counts[t.of] !== undefined ? (
                          <span className="text-sm font-normal text-muted-foreground"> / {data.counts[t.of]}</span>
                        ) : null}
                      </span>
                      <span className="text-xs text-muted-foreground">{t.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </SectionCard>
          ) : null}

          {blocklist ? (
            <SectionCard title="Blocklist by category">
              {blocklist.length === 0 ? (
                <p className="text-sm text-muted-foreground">No blocklist entries yet.</p>
              ) : (
                <dl className="space-y-1.5 text-sm">
                  {blocklist.map(([category, total]) => (
                    <div key={category} className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">{humanize(category)}</dt>
                      <dd className="tabular-nums">{total}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </SectionCard>
          ) : null}

          <SectionCard title="Team">
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Primary contact</dt>
                <dd>
                  {client.primary_contact_name ?? "—"}
                  {client.primary_contact_email ? <span className="block text-muted-foreground">{client.primary_contact_email}</span> : null}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Assigned team</dt>
                <dd>
                  {assignments.length === 0 ? (
                    "No one assigned"
                  ) : (
                    <ul className="space-y-1">
                      {assignments.map((a) => (
                        <li key={a.id}>
                          {a.user?.name ?? "Removed user"} <span className="text-muted-foreground">· {humanize(a.role)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
            </dl>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
