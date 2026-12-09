"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Inbox,
  MessageCircleQuestion,
  ShieldAlert,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonCards, SkeletonRows } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { api } from "@/lib/api";
import { formatDateTime, formatRelative, humanize } from "@/lib/format";
import { CLIENT_STATUSES, FORM_STATUSES } from "@/lib/types";
import { useAuth } from "@/lib/auth";
import { ALL, DEPARTMENTS, fromSelect, useTeamDirectory } from "./shared";
import { SubmissionsChart, type SubmissionDay } from "./submissions-chart";

type Counts = Record<string, number>;
type ClientRef = { id: string; company_name: string } | null;

export type DashboardData = {
  totals: {
    clients: number;
    new_clients: number;
    awaiting_review: number;
    changes_requested: number;
    open_clarifications: number;
    ready_for_launch: number;
    active: number;
  };
  status_counts: Counts | [];
  connected_calendars: number;
  recent_submissions: { id: string; client_id: string; kind: string; status: string; submitted_at: string; client: ClientRef }[];
  pending_clarifications: { id: string; client_id: string; field_label: string | null; message: string | null; status: string; created_at: string; client: ClientRef }[];
  upcoming_deadlines: { id: string; client_id: string; title: string | null; body: string | null; due_at: string; department: string | null; client: ClientRef }[];
  readiness_overview: { average: number; ready: number };
  form_status: { onboarding: Counts | []; infrastructure: Counts | [] };
  submissions_by_day: SubmissionDay[];
  average_completion_hours: Record<string, number | null> | [];
  common_blockers: { label: string; total: number | string }[];
  needs_attention: {
    id: string;
    company_name: string;
    reference: string;
    status: string;
    last_activity_at: string | null;
    onboarding_progress: number;
    infrastructure_progress: number;
    readiness_progress: number;
    account_manager: { id: string; name: string } | null;
  }[];
  recent_activity: { id: number; actor_type: string; actor_label: string | null; action: string; client_id: string | null; client?: { id: string; company_name: string } | null; resource_type: string | null; created_at: string }[];
  range: string;
};

/** Laravel serialises an empty keyed collection as []; normalise to an object. */
const asCounts = (v: Counts | [] | undefined | null): Counts => (v && !Array.isArray(v) ? v : {});
const n = (v: unknown) => Number(v) || 0;

const RANGES = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "365d", label: "Last 12 months" },
  { value: "all", label: "All time" },
];

type Filters = { range: string; status: string; account_manager_id: string; department: string; form_status: string };
const DEFAULT_FILTERS: Filters = { range: "30d", status: ALL, account_manager_id: ALL, department: ALL, form_status: ALL };

export function DashboardView() {
  const { can } = useAuth();
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const directory = useTeamDirectory();
  const canSeeClients = can("clients.view") || can("clients.view_all");

  const query = useQuery({
    queryKey: ["dashboard", filters],
    queryFn: async () =>
      (
        await api.get<{ data: DashboardData }>("/dashboard", {
          range: filters.range,
          status: fromSelect(filters.status),
          account_manager_id: fromSelect(filters.account_manager_id),
          department: fromSelect(filters.department),
          form_status: fromSelect(filters.form_status),
        })
      ).data,
    placeholderData: keepPreviousData,
  });

  const set = (key: keyof Filters) => (value: string) => setFilters((f) => ({ ...f, [key]: value }));
  const filtered = JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description="Client onboarding and campaign readiness at a glance."
        actions={
          can("clients.create") ? (
            <Button asChild>
              <Link href="/admin/clients/new">New client</Link>
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Dashboard filters">
        <FilterSelect label="Date range" value={filters.range} onChange={set("range")} options={RANGES} />
        <FilterSelect
          label="Client status"
          value={filters.status}
          onChange={set("status")}
          options={[{ value: ALL, label: "All statuses" }, ...CLIENT_STATUSES.map((s) => ({ value: s, label: humanize(s) }))]}
        />
        <FilterSelect
          label="Account manager"
          value={filters.account_manager_id}
          onChange={set("account_manager_id")}
          options={[{ value: ALL, label: "All account managers" }, ...(directory.data ?? []).map((u) => ({ value: u.id, label: u.name }))]}
        />
        <FilterSelect
          label="Department"
          value={filters.department}
          onChange={set("department")}
          options={[{ value: ALL, label: "All departments" }, ...DEPARTMENTS]}
        />
        <FilterSelect
          label="Form status"
          value={filters.form_status}
          onChange={set("form_status")}
          options={[{ value: ALL, label: "Any form status" }, ...FORM_STATUSES.map((s) => ({ value: s, label: humanize(s) }))]}
        />
        {filtered ? (
          <Button variant="ghost" size="sm" onClick={() => setFilters(DEFAULT_FILTERS)}>
            Reset filters
          </Button>
        ) : null}
      </div>
      {filters.department !== ALL ? (
        <p className="-mt-3 text-xs text-muted-foreground">Department shows clients with open readiness items for that department.</p>
      ) : null}

      {query.isError ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : !query.data ? (
        <div className="space-y-6">
          <SkeletonCards count={8} />
          <SkeletonRows rows={6} />
        </div>
      ) : (
        <DashboardBody data={query.data} canSeeClients={canSeeClients} fetching={query.isFetching} />
      )}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: readonly { value: string; label: string }[];
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger size="sm" aria-label={label} className="min-w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function DashboardBody({ data, canSeeClients, fetching }: { data: DashboardData; canSeeClients: boolean; fetching: boolean }) {
  const [now] = useState(() => Date.now());
  const status = asCounts(data.status_counts);
  const infra = asCounts(data.form_status.infrastructure);
  const onboarding = asCounts(data.form_status.onboarding);
  const avg = asCounts(data.average_completion_hours as Counts | []);
  const rangeLabel = RANGES.find((r) => r.value === data.range)?.label.toLowerCase() ?? "";

  const metrics: { label: string; value: number; hint?: string; href?: string }[] = [
    { label: "Total clients", value: n(data.totals.clients), hint: `${n(data.totals.new_clients)} new (${rangeLabel})`, href: "/admin/clients" },
    { label: "Active clients", value: n(data.totals.active), hint: "Status: active" },
    { label: "Awaiting onboarding", value: n(status.not_started), hint: "Onboarding not started" },
    { label: "Onboarding in progress", value: n(status.onboarding_in_progress), hint: "Client status" },
    { label: "Infrastructure pending", value: n(infra.not_started) + n(infra.in_progress), hint: "Forms not started or in progress" },
    { label: "Awaiting review", value: n(data.totals.awaiting_review), hint: "Submitted forms", href: "/admin/submissions" },
    { label: "Changes requested", value: n(data.totals.changes_requested), hint: `${n(data.totals.open_clarifications)} open clarifications` },
    { label: "Ready for launch", value: n(data.totals.ready_for_launch), hint: "Client status" },
    { label: "Connected calendars", value: n(data.connected_calendars), hint: "Connected and verified" },
  ];

  return (
    <div className="space-y-6" aria-busy={fetching}>
      <section aria-label="Key metrics" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {metrics.map((m) => (
          <MetricCard key={m.label} {...m} />
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-sm font-medium">Submissions over time</CardTitle>
            <CardDescription>Forms submitted per day ({rangeLabel}).</CardDescription>
          </CardHeader>
          <CardContent>
            <SubmissionsChart data={data.submissions_by_day} range={data.range} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Completion overview</CardTitle>
            <CardDescription>Form status distribution and average time to submit.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <FormDistribution title="Onboarding" counts={onboarding} hours={avg.onboarding} />
            <FormDistribution title="Infrastructure" counts={infra} hours={avg.infrastructure} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Clients needing attention" description="Submitted, awaiting review, or inactive for 7+ days." className="lg:col-span-2">
          {data.needs_attention.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="Nothing needs attention" description="No clients match the attention rules right now." className="py-6" />
          ) : (
            <ul className="divide-y">
              {data.needs_attention.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                  <div className="min-w-0 flex-1">
                    <ClientLink id={c.id} name={c.company_name} enabled={canSeeClients} />
                    <p className="text-xs text-muted-foreground">
                      {c.reference} · {c.account_manager?.name ?? "No account manager"} · Last activity {formatRelative(c.last_activity_at)}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Onboarding {c.onboarding_progress}% · Infra {c.infrastructure_progress}%
                  </span>
                  <StatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Readiness overview" description="Campaign readiness across filtered clients.">
          <div className="space-y-4">
            <div>
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-muted-foreground">Average readiness</span>
                <span className="text-2xl font-medium tabular-nums">{n(data.readiness_overview.average)}%</span>
              </div>
              <Progress value={n(data.readiness_overview.average)} className="mt-2 h-1.5" aria-label="Average readiness" />
            </div>
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground tabular-nums">{n(data.readiness_overview.ready)}</span> of{" "}
              <span className="tabular-nums">{n(data.totals.clients)}</span> clients are 100% ready.
            </p>
            <div>
              <h3 className="mb-2 text-xs font-medium text-muted-foreground">Common blockers</h3>
              {data.common_blockers.length === 0 ? (
                <p className="text-sm text-muted-foreground">No open blocking items.</p>
              ) : (
                <ul className="space-y-1.5 text-sm">
                  {data.common_blockers.map((b) => (
                    <li key={b.label} className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <ShieldAlert className="size-3.5 shrink-0 text-warning" aria-hidden />
                        <span className="truncate">{b.label}</span>
                      </span>
                      <span className="text-muted-foreground tabular-nums">
                        {n(b.total)} client{n(b.total) === 1 ? "" : "s"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Recent submissions" description="Latest submitted forms." action={<Link className="text-xs underline-offset-4 hover:underline" href="/admin/submissions">Review queue</Link>}>
          {data.recent_submissions.length === 0 ? (
            <EmptyState icon={Inbox} title="No submissions yet" className="py-6" />
          ) : (
            <ul className="divide-y">
              {data.recent_submissions.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    {canSeeClients ? (
                      <Link href={`/admin/clients/${s.client_id}/${s.kind}`} className="block truncate text-sm font-medium hover:underline">
                        {s.client?.company_name ?? "Client"}
                      </Link>
                    ) : (
                      <span className="block truncate text-sm font-medium">{s.client?.company_name ?? "Client"}</span>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {humanize(s.kind)} · {formatRelative(s.submitted_at)}
                    </p>
                  </div>
                  <StatusBadge status={s.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Pending clarifications" description="Open or awaiting your review.">
          {data.pending_clarifications.length === 0 ? (
            <EmptyState icon={MessageCircleQuestion} title="No pending clarifications" className="py-6" />
          ) : (
            <ul className="divide-y">
              {data.pending_clarifications.map((c) => (
                <li key={c.id} className="space-y-0.5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <ClientLink id={c.client_id} name={c.client?.company_name ?? "Client"} enabled={canSeeClients} />
                    <StatusBadge status={c.status} />
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {c.field_label ? <span className="font-medium text-foreground">{c.field_label}: </span> : null}
                    {c.message}
                  </p>
                  <p className="text-xs text-muted-foreground">{formatRelative(c.created_at)}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Upcoming internal deadlines" description="Open tasks with a due date.">
          {data.upcoming_deadlines.length === 0 ? (
            <EmptyState icon={CalendarClock} title="No upcoming deadlines" className="py-6" />
          ) : (
            <ul className="divide-y">
              {data.upcoming_deadlines.map((d) => {
                const overdue = new Date(d.due_at).getTime() < now;
                return (
                  <li key={d.id} className="space-y-0.5 py-2.5">
                    <p className="truncate text-sm font-medium">{d.title || "Untitled task"}</p>
                    <p className="text-xs text-muted-foreground">
                      <ClientLink id={d.client_id} name={d.client?.company_name ?? "Client"} enabled={canSeeClients} small />
                      {d.department ? ` · ${humanize(d.department)}` : ""}
                    </p>
                    <p className={overdue ? "flex items-center gap-1 text-xs text-destructive" : "text-xs text-muted-foreground"}>
                      {overdue ? <AlertTriangle className="size-3" aria-hidden /> : null}
                      {overdue ? "Overdue · " : "Due "}
                      {formatDateTime(d.due_at)}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Recent client and team activity" description="Submissions, approvals, imports and other key events.">
        {data.recent_activity.length === 0 ? (
          <EmptyState icon={Activity} title="No recent activity" className="py-6" />
        ) : (
          <ul className="divide-y">
            {data.recent_activity.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div className="flex min-w-0 items-center gap-2">
                  <ClipboardList className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">
                    <span className="font-medium">{a.actor_label || humanize(a.actor_type)}</span> <span className="text-muted-foreground">·</span>{" "}
                    {humanize(a.action.replace(/\./g, " "))}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {a.client_id && canSeeClients ? (
                    <Link href={`/admin/clients/${a.client_id}`} className="hover:text-foreground hover:underline">
                      {a.client?.company_name ?? "Open client"}
                    </Link>
                  ) : null}
                  <time dateTime={a.created_at} title={formatDateTime(a.created_at)}>
                    {formatRelative(a.created_at)}
                  </time>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function MetricCard({ label, value, hint, href }: { label: string; value: number; hint?: string; href?: string }) {
  const body = (
    <>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-medium tabular-nums">{value.toLocaleString()}</p>
      {hint ? <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p> : null}
    </>
  );
  const cls = "block rounded-lg border bg-card p-4";
  return href ? (
    <Link href={href} className={`${cls} transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function FormDistribution({ title, counts, hours }: { title: string; counts: Counts; hours: number | null | undefined }) {
  const total = FORM_STATUSES.reduce((s, k) => s + n(counts[k]), 0);
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        <span className="text-xs text-muted-foreground">
          {hours !== null && hours !== undefined ? (
            <>
              Avg. <span className="font-medium text-foreground tabular-nums">{hours}</span> h to submit
            </>
          ) : (
            "No completed forms in range"
          )}
        </span>
      </div>
      {total === 0 ? (
        <p className="text-xs text-muted-foreground">No forms.</p>
      ) : (
        <dl className="space-y-1.5">
          {FORM_STATUSES.map((s) => {
            const v = n(counts[s]);
            return (
              <div key={s} className="grid grid-cols-[8.5rem_1fr_2rem] items-center gap-2 text-xs">
                <dt className="truncate text-muted-foreground">{humanize(s)}</dt>
                <div className="h-1.5 rounded-full bg-muted" aria-hidden>
                  <div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${(v / total) * 100}%` }} />
                </div>
                <dd className="text-right tabular-nums">{v}</dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
  );
}

function Panel({
  title,
  description,
  action,
  className,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className={className}>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div className="space-y-1">
          <CardTitle className="text-sm font-medium">{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </div>
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function ClientLink({ id, name, enabled, small }: { id: string; name: string; enabled: boolean; small?: boolean }) {
  const cls = small ? "" : "block truncate text-sm font-medium";
  return enabled ? (
    <Link href={`/admin/clients/${id}`} className={`${cls} hover:underline`}>
      {name}
    </Link>
  ) : (
    <span className={cls}>{name}</span>
  );
}

