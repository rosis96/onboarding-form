"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Eye, History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { api } from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/format";
import type { Answers, FormKind, FormSchema } from "@/lib/types";
import { AnswerValue, RawValue, type AnswerContext } from "@/components/review/answer-value";
import { SectionAnswers } from "@/components/review/section-answers";
import { findField, sectionTitle } from "@/components/review/review-utils";
import type { RevisionChange, RevisionSummary } from "@/components/clients/types";

type CompareResponse = { data: { from: { id: string; number: number }; to: { id: string; number: number }; changes: RevisionChange[] } };
type RevisionResponse = {
  data: {
    id: string;
    revision_number: number;
    reason: string | null;
    data: Answers;
    changed_keys: string[] | null;
    schema: FormSchema | null;
    submitted_by_label: string | null;
    created_at: string | null;
  };
};

function ChangeValue({ change, value, schema, ctx }: { change: RevisionChange; value: unknown; schema: FormSchema; ctx: AnswerContext }) {
  const found = findField(schema, change.key);
  return found ? <AnswerValue field={found.field} value={value} ctx={ctx} /> : <RawValue value={value} />;
}

function CompareView({ clientId, kind, from, to, schema, ctx }: { clientId: string; kind: FormKind; from: string; to: string; schema: FormSchema; ctx: AnswerContext }) {
  const query = useQuery({
    queryKey: ["client", clientId, "form", kind, "compare", from, to],
    queryFn: () => api.get<CompareResponse>(`/clients/${clientId}/forms/${kind}/compare`, { from, to }),
  });

  if (query.isLoading) return <SkeletonRows rows={3} />;
  if (query.error) return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  const changes = query.data?.data.changes ?? [];
  if (!changes.length) return <p className="text-sm text-muted-foreground">No answers changed between these revisions.</p>;

  return (
    <ul className="divide-y rounded-lg border">
      {changes.map((c) => (
        <li key={c.key} className="space-y-2 p-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-sm font-medium">{c.label ?? c.key}</span>
            {c.section ? <span className="text-xs text-muted-foreground">{sectionTitle(schema, c.section)}</span> : null}
          </div>
          <div className="grid gap-2 md:grid-cols-[1fr_auto_1fr] md:items-start">
            <div className="min-w-0 rounded-md border border-destructive/20 bg-destructive/5 p-2">
              <p className="mb-1 text-xs text-muted-foreground">Before</p>
              <ChangeValue change={c} value={c.before} schema={schema} ctx={ctx} />
            </div>
            <ArrowRight className="hidden size-4 self-center text-muted-foreground md:block" aria-hidden />
            <div className="min-w-0 rounded-md border border-success/20 bg-success/5 p-2">
              <p className="mb-1 text-xs text-muted-foreground">After</p>
              <ChangeValue change={c} value={c.after} schema={schema} ctx={ctx} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function RevisionSheet({ clientId, kind, revisionId, onClose, fallbackSchema, ctx }: { clientId: string; kind: FormKind; revisionId: string | null; onClose: () => void; fallbackSchema: FormSchema; ctx: AnswerContext }) {
  const query = useQuery({
    queryKey: ["client", clientId, "form", kind, "revision", revisionId],
    queryFn: () => api.get<RevisionResponse>(`/clients/${clientId}/forms/${kind}/revisions/${revisionId}`),
    enabled: !!revisionId,
  });
  const rev = query.data?.data;
  const schema = rev?.schema && rev.schema.sections ? rev.schema : fallbackSchema;

  return (
    <Sheet open={!!revisionId} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{rev ? `Revision ${rev.revision_number}` : "Revision"}</SheetTitle>
          <SheetDescription>
            {rev ? `${humanize(rev.reason ?? "submitted")} · ${rev.submitted_by_label ?? "Client"} · ${formatDateTime(rev.created_at)}` : "Loading…"}
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-4 px-4 pb-6">
          {query.isLoading ? <SkeletonRows rows={5} /> : null}
          {query.error ? <QueryError error={query.error} onRetry={() => query.refetch()} /> : null}
          {rev
            ? schema.sections.map((s) => (
                <SectionAnswers key={s.key} section={s} ctx={{ ...ctx, answers: rev.data ?? {} }} idPrefix={null} changedKeys={new Set(rev.changed_keys ?? [])} />
              ))
            : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function RevisionHistory({ clientId, kind, revisions, schema, ctx }: { clientId: string; kind: FormKind; revisions: RevisionSummary[]; schema: FormSchema; ctx: AnswerContext }) {
  const sorted = [...revisions].sort((a, b) => b.revision_number - a.revision_number);
  const [from, setFrom] = useState<string | null>(sorted[1]?.id ?? null);
  const [to, setTo] = useState<string | null>(sorted[0]?.id ?? null);
  const [viewing, setViewing] = useState<string | null>(null);

  if (!sorted.length) {
    return <EmptyState icon={History} title="No revisions yet" description="A revision is saved each time the client submits this form." />;
  }

  const label = (r: RevisionSummary) => `Revision ${r.revision_number} · ${formatDateTime(r.created_at)}`;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">Revisions</CardTitle>
          <CardDescription>Each submission keeps a full snapshot of the answers.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {sorted.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">Revision {r.revision_number}</span>
                    <Badge variant="outline" className="font-normal">
                      {humanize(r.reason ?? "submitted")}
                    </Badge>
                    {r.changed_keys ? <span className="text-xs text-muted-foreground">{r.changed_keys.length} changed answer{r.changed_keys.length === 1 ? "" : "s"}</span> : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {r.submitted_by_label ?? humanize(r.submitted_by_type ?? "client")} · {formatDateTime(r.created_at)}
                  </p>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={() => setViewing(r.id)}>
                  <Eye aria-hidden />
                  View answers
                </Button>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">Compare revisions</CardTitle>
          <CardDescription>Shows every answer that changed, old → new.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {sorted.length < 2 ? (
            <p className="text-sm text-muted-foreground">There is only one revision, so there is nothing to compare yet.</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="compare-from">From</Label>
                  <Select value={from ?? undefined} onValueChange={setFrom}>
                    <SelectTrigger id="compare-from" className="w-full">
                      <SelectValue placeholder="Choose a revision" />
                    </SelectTrigger>
                    <SelectContent>
                      {sorted.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {label(r)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="compare-to">To</Label>
                  <Select value={to ?? undefined} onValueChange={setTo}>
                    <SelectTrigger id="compare-to" className="w-full">
                      <SelectValue placeholder="Choose a revision" />
                    </SelectTrigger>
                    <SelectContent>
                      {sorted.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {label(r)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {from && to && from !== to ? (
                <CompareView clientId={clientId} kind={kind} from={from} to={to} schema={schema} ctx={ctx} />
              ) : (
                <p className="text-sm text-muted-foreground">Choose two different revisions.</p>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <RevisionSheet clientId={clientId} kind={kind} revisionId={viewing} onClose={() => setViewing(null)} fallbackSchema={schema} ctx={ctx} />
    </div>
  );
}
