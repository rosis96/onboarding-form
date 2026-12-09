"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ClipboardCheck, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type DataTableColumn } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { QueryError } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { ALL } from "@/components/dashboard/shared";
import { api, type Paginated } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime, formatRelative, humanize } from "@/lib/format";

type SubmissionRow = {
  id: string;
  submission_id: string | null;
  kind: "onboarding" | "infrastructure";
  status: string;
  progress: number;
  submitted_at: string | null;
  revision_number: number | null;
  open_clarifications: number;
  responded_clarifications: number;
  client: { id: string; company_name: string; reference: string; account_manager: string | null };
};

const STATUS_FILTERS: Record<string, { label: string; statuses: string[] }> = {
  queue: { label: "Needs review", statuses: ["submitted", "changes_requested"] },
  submitted: { label: "Submitted", statuses: ["submitted"] },
  changes_requested: { label: "Changes requested", statuses: ["changes_requested"] },
  approved: { label: "Approved", statuses: ["approved"] },
  in_progress: { label: "In progress", statuses: ["in_progress"] },
  not_started: { label: "Not started", statuses: ["not_started"] },
};

export default function SubmissionsPage() {
  const router = useRouter();
  const { can, user } = useAuth();
  const [statusKey, setStatusKey] = useState("queue");
  const [kind, setKind] = useState(ALL);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const params = {
    status: STATUS_FILTERS[statusKey]!.statuses,
    kind: kind === ALL ? undefined : kind,
    search: debounced,
    page,
    per_page: perPage,
  };
  const query = useQuery({
    queryKey: ["submissions", params],
    queryFn: () => api.get<Paginated<SubmissionRow>>("/submissions", params),
    placeholderData: keepPreviousData,
    enabled: !!user && can("submissions.view"),
  });

  const href = (r: SubmissionRow) => `/admin/clients/${r.client.id}/${r.kind}`;

  const columns: DataTableColumn<SubmissionRow>[] = [
    {
      id: "client",
      header: "Client",
      enableHiding: false,
      cell: ({ row }) => (
        <div className="min-w-40">
          <Link href={href(row.original)} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
            {row.original.client.company_name}
          </Link>
          <p className="text-xs text-muted-foreground">{row.original.client.reference}</p>
        </div>
      ),
    },
    { id: "kind", header: "Form", meta: { label: "Form" }, cell: ({ row }) => humanize(row.original.kind) },
    { id: "status", header: "Status", meta: { label: "Status" }, cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "revision",
      header: "Revision",
      meta: { label: "Revision" },
      cell: ({ row }) => (row.original.revision_number ? `#${row.original.revision_number}` : "—"),
    },
    {
      id: "clarifications",
      header: "Clarifications",
      meta: { label: "Clarifications" },
      cell: ({ row }) => {
        const { open_clarifications: open, responded_clarifications: responded } = row.original;
        if (!open && !responded) return <span className="text-muted-foreground">None</span>;
        return (
          <span className="text-sm">
            {open ? `${open} open` : ""}
            {open && responded ? " · " : ""}
            {responded ? <span className="font-medium text-info">{responded} responded</span> : null}
          </span>
        );
      },
    },
    { id: "progress", header: "Progress", meta: { label: "Progress" }, cell: ({ row }) => <span className="tabular-nums">{row.original.progress}%</span> },
    { id: "account_manager", header: "Account manager", meta: { label: "Account manager" }, cell: ({ row }) => row.original.client.account_manager ?? "—" },
    {
      id: "submitted_at",
      header: "Submitted",
      meta: { label: "Submitted" },
      cell: ({ row }) => <span title={formatDateTime(row.original.submitted_at)} className="whitespace-nowrap text-muted-foreground">{formatRelative(row.original.submitted_at)}</span>,
    },
  ];

  if (user && !can("submissions.view")) {
    return (
      <div>
        <PageHeader title="Submissions" />
        <EmptyState icon={ClipboardCheck} title="Access restricted" description="You need the “View submissions” permission to see the review queue." />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Submissions" description="Submitted client forms waiting for review, clarifications and approval." />
      {query.isError ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={query.data?.data ?? []}
          getRowId={(r) => r.id}
          isLoading={query.isLoading || !user}
          page={query.data?.meta.current_page ?? page}
          lastPage={query.data?.meta.last_page ?? 1}
          total={query.data?.meta.total}
          perPage={perPage}
          onPageChange={setPage}
          onPerPageChange={(n) => {
            setPerPage(n);
            setPage(1);
          }}
          onRowClick={(r) => router.push(href(r))}
          caption="Submissions"
          toolbar={
            <>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  type="search"
                  aria-label="Search by client name"
                  placeholder="Search client…"
                  className="h-8 pl-8"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <Select
                value={statusKey}
                onValueChange={(v) => {
                  setStatusKey(v);
                  setPage(1);
                }}
              >
                <SelectTrigger size="sm" aria-label="Status" className="min-w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(STATUS_FILTERS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={kind}
                onValueChange={(v) => {
                  setKind(v);
                  setPage(1);
                }}
              >
                <SelectTrigger size="sm" aria-label="Form" className="min-w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All forms</SelectItem>
                  <SelectItem value="onboarding">Onboarding</SelectItem>
                  <SelectItem value="infrastructure">Infrastructure</SelectItem>
                </SelectContent>
              </Select>
            </>
          }
          empty={
            <EmptyState
              icon={ClipboardCheck}
              title={statusKey === "queue" ? "The review queue is empty" : "No forms match these filters"}
              description={statusKey === "queue" ? "Submitted forms and requested changes will appear here." : undefined}
              className="border-0"
            />
          }
        />
      )}
    </div>
  );
}
