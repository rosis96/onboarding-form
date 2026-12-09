"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, FileQuestion, Info, MessageSquarePlus, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import type { FormKind } from "@/lib/types";
import { useClient } from "@/components/clients/client-context";
import type { FormReviewData } from "@/components/clients/types";
import type { AnswerContext } from "@/components/review/answer-value";
import { ClarificationList } from "@/components/review/clarification-list";
import { ReopenDialog } from "@/components/review/reopen-dialog";
import { RequestClarificationsDialog } from "@/components/review/request-clarifications-dialog";
import { formQueryKey, sectionTitle, useInvalidateReview } from "@/components/review/review-utils";
import { RevisionHistory } from "@/components/review/revision-history";
import { SectionAnswers } from "@/components/review/section-answers";
import { SectionReviewDialog } from "@/components/review/section-review-dialog";

const TITLES: Record<FormKind, string> = { onboarding: "Onboarding form", infrastructure: "Infrastructure form" };
const REVIEWABLE = ["submitted", "approved", "changes_requested"];

export function SubmissionReview({ kind }: { kind: FormKind }) {
  const { clientId, client } = useClient();
  const { can } = useAuth();
  const canReview = can("submissions.review");
  const canApprove = can("submissions.approve");
  const invalidate = useInvalidateReview(clientId, kind);

  const query = useQuery({
    queryKey: formQueryKey(clientId, kind),
    queryFn: () => api.get<{ data: FormReviewData }>(`/clients/${clientId}/forms/${kind}`),
  });
  const data = query.data?.data;

  const [viewChoice, setViewChoice] = useState<"submitted" | "draft">("submitted");
  const [selection, setSelection] = useState<Record<string, string>>({});
  const [clarifyOpen, setClarifyOpen] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [tab, setTab] = useState("responses");

  // Scroll to #field-… / #section-… anchors once the answers are rendered.
  useEffect(() => {
    if (!data || typeof window === "undefined" || !window.location.hash) return;
    const el = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
    el?.scrollIntoView({ block: "start" });
  }, [data]);

  const openByField = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of data?.clarifications ?? []) {
      if ((c.status === "open" || c.status === "responded") && c.field_key) {
        const top = c.field_key.split(".")[0]!;
        map[top] = (map[top] ?? 0) + 1;
      }
    }
    return map;
  }, [data]);

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonRows rows={2} />
        <SkeletonRows rows={6} />
      </div>
    );
  }
  if (query.error) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return <EmptyState icon={FileQuestion} title={`No ${kind} form for this client`} description="This client does not have this form set up." />;
    }
    return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  }
  if (!data) return null;

  const { instance, schema } = data;
  const status = instance.status;
  const submittedOnce = !!data.latest_revision;
  const hasBoth = submittedOnce && status !== "approved" && status !== "submitted";
  const view = submittedOnce ? (hasBoth ? viewChoice : "submitted") : "draft";
  const answers = view === "submitted" && data.latest_revision ? data.latest_revision.data ?? {} : data.draft_answers ?? {};
  const ctx: AnswerContext = { clientId, answers, files: data.files ?? {}, scenarioTemplates: data.scenario_templates ?? [] };
  const changedKeys = view === "submitted" && data.latest_revision?.changed_keys ? new Set(data.latest_revision.changed_keys) : undefined;
  const reviewsBySection = Object.fromEntries((data.section_reviews ?? []).map((r) => [r.section_key, r]));
  const openCount = data.clarifications.filter((c) => c.status === "open" || c.status === "responded").length;
  const selectedCount = Object.keys(selection).length;

  const reviewable = REVIEWABLE.includes(status) && !!data.submission_id;
  const notSubmittedReason = "Available once the client has submitted the form.";
  const reviewReason = !canReview ? "You need the submissions.review permission." : !reviewable ? notSubmittedReason : null;
  const approveReason = !canApprove
    ? "You need the submissions.approve permission."
    : status === "approved"
      ? "This form is already approved."
      : status === "changes_requested"
        ? "Resolve or cancel the open clarification requests first."
        : status !== "submitted"
          ? notSubmittedReason
          : null;

  const toggleField = (fieldKey: string, sectionKey: string) =>
    setSelection((s) => {
      const next = { ...s };
      if (next[fieldKey]) delete next[fieldKey];
      else next[fieldKey] = sectionKey;
      return next;
    });

  const afterClarify = async () => {
    setSelection({});
    await invalidate();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2">
          <h2 className="text-base font-medium">{TITLES[kind]}</h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <StatusBadge status={status} />
            <span>
              {instance.template.name} · v{instance.version.number}
              {instance.version.client_override ? " (client-specific version)" : ""}
            </span>
            {instance.submitted_at ? <span>Submitted {formatDateTime(instance.submitted_at)}</span> : null}
            {instance.approved_at ? <span>Approved {formatDateTime(instance.approved_at)}</span> : null}
            {!instance.is_enabled ? <span className="text-warning">Disabled for this client</span> : null}
          </div>
          <div className="flex max-w-xs items-center gap-2">
            <Progress value={instance.progress} aria-label={`${instance.progress}% complete`} />
            <span className="text-xs text-muted-foreground tabular-nums">{instance.progress}%</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canReview ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!reviewable}
              title={!reviewable ? notSubmittedReason : undefined}
              onClick={() => setReopenOpen(true)}
            >
              <RotateCcw aria-hidden />
              Reopen
            </Button>
          ) : null}
          {canApprove ? (
            approveReason ? (
              <Button type="button" size="sm" disabled title={approveReason}>
                <CheckCircle2 aria-hidden />
                Approve submission
              </Button>
            ) : (
              <ConfirmDialog
                trigger={
                  <Button type="button" size="sm">
                    <CheckCircle2 aria-hidden />
                    Approve submission
                  </Button>
                }
                title={`Approve the ${kind} submission?`}
                description="All sections are marked approved, responded clarifications are resolved and the client is emailed a confirmation. You can reopen the form later if needed."
                confirmLabel="Approve"
                onConfirm={async () => {
                  try {
                    await api.post(`/submissions/${data.submission_id}/approve`);
                    await invalidate();
                    toast.success("Submission approved.");
                  } catch (e) {
                    toast.error(errorMessage(e));
                    throw e;
                  }
                }}
              />
            )
          ) : null}
        </div>
      </div>

      {approveReason && canApprove && status !== "approved" ? (
        <p className="-mt-3 text-xs text-muted-foreground">Approval: {approveReason}</p>
      ) : null}

      {!submittedOnce ? (
        <Alert>
          <Info aria-hidden />
          <AlertTitle>Draft — not yet submitted</AlertTitle>
          <AlertDescription>
            {status === "not_started"
              ? "The client has not started this form yet. Nothing has been submitted for review."
              : `The client is working on this form (${instance.progress}% complete). These are their saved answers so far; review actions become available after they submit.`}
          </AlertDescription>
        </Alert>
      ) : null}

      {status === "changes_requested" ? (
        <Alert>
          <MessageSquarePlus aria-hidden />
          <AlertTitle>Changes requested</AlertTitle>
          <AlertDescription>
            {instance.editable_scope?.mode === "all"
              ? "The whole form is open for the client to edit."
              : `The client can edit ${[
                  ...(instance.editable_scope?.sections ?? []).map((s) => `the “${sectionTitle(schema, s)}” section`),
                  ...(instance.editable_scope?.fields ?? []).map((f) => `“${schema.sections.flatMap((s) => s.fields).find((x) => x.key === f)?.label ?? f}”`),
                ].join(", ") || "the requested questions"}.`}{" "}
            {openCount ? `${openCount} clarification${openCount === 1 ? " is" : "s are"} still open.` : null}
          </AlertDescription>
        </Alert>
      ) : null}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="responses">Responses</TabsTrigger>
          <TabsTrigger value="clarifications">Clarifications{openCount ? ` (${openCount} open)` : ""}</TabsTrigger>
          <TabsTrigger value="revisions">Revisions ({data.revisions.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="responses" className="mt-4 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {hasBoth ? (
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={viewChoice}
                onValueChange={(v) => v && setViewChoice(v as "submitted" | "draft")}
                aria-label="Which answers to show"
              >
                <ToggleGroupItem value="submitted">Last submitted (rev. {data.latest_revision!.number})</ToggleGroupItem>
                <ToggleGroupItem value="draft">Current draft</ToggleGroupItem>
              </ToggleGroup>
            ) : (
              <p className="text-xs text-muted-foreground">
                {view === "submitted" ? `Showing submitted answers (revision ${data.latest_revision!.number}).` : "Showing the client's saved draft."}
              </p>
            )}
            {canReview && reviewable ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground" aria-live="polite">
                  {selectedCount ? `${selectedCount} question${selectedCount === 1 ? "" : "s"} selected` : "Tick questions to request clarification"}
                </span>
                {selectedCount ? (
                  <Button type="button" size="sm" variant="ghost" onClick={() => setSelection({})}>
                    <X aria-hidden />
                    Clear
                  </Button>
                ) : null}
                <Button type="button" size="sm" disabled={!selectedCount} onClick={() => setClarifyOpen(true)}>
                  <MessageSquarePlus aria-hidden />
                  Request clarification
                </Button>
              </div>
            ) : null}
          </div>

          {data.completion.missing.length ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-medium">
                  Missing required answers ({data.completion.answered}/{data.completion.required} answered)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {data.completion.missing.map((m) => (
                    <li key={m.field}>
                      <a href={`#field-${m.field}`} className="underline underline-offset-4 hover:text-foreground">
                        {m.label}
                      </a>{" "}
                      <span className="text-xs text-muted-foreground">({sectionTitle(schema, m.section)})</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          {schema.sections.length === 0 ? (
            <EmptyState title="This form has no sections" />
          ) : (
            schema.sections.map((section) => (
              <SectionAnswers
                key={section.key}
                section={section}
                ctx={ctx}
                review={reviewsBySection[section.key]}
                changedKeys={changedKeys}
                openByField={openByField}
                selection={canReview && reviewable ? selection : undefined}
                onToggleField={canReview && reviewable ? toggleField : undefined}
                actions={
                  canReview ? (
                    <SectionReviewDialog
                      submissionId={data.submission_id}
                      sectionKey={section.key}
                      sectionTitle={section.title}
                      review={reviewsBySection[section.key]}
                      canApprove={canApprove}
                      disabledReason={reviewReason}
                      onDone={invalidate}
                    />
                  ) : null
                }
              />
            ))
          )}
        </TabsContent>

        <TabsContent value="clarifications" className="mt-4">
          <ClarificationList clarifications={data.clarifications} schema={schema} ctx={ctx} canReview={canReview} onDone={invalidate} />
        </TabsContent>

        <TabsContent value="revisions" className="mt-4">
          <RevisionHistory key={data.revisions.length} clientId={clientId} kind={kind} revisions={data.revisions} schema={schema} ctx={ctx} />
        </TabsContent>
      </Tabs>

      {data.submission_id ? (
        <>
          <RequestClarificationsDialog
            open={clarifyOpen}
            onOpenChange={setClarifyOpen}
            submissionId={data.submission_id}
            schema={schema}
            selection={selection}
            hasPrimaryEmail={!!client.primary_contact_email}
            onDone={afterClarify}
          />
          <ReopenDialog open={reopenOpen} onOpenChange={setReopenOpen} submissionId={data.submission_id} schema={schema} onDone={invalidate} />
        </>
      ) : null}
    </div>
  );
}
