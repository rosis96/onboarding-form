"use client";

import { useState } from "react";
import { MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { EmptyState } from "@/components/app/empty-state";
import { StatusBadge } from "@/components/app/status-badge";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { FormSchema } from "@/lib/types";
import { AnswerValue, RawValue, type AnswerContext } from "@/components/review/answer-value";
import { findField, sectionTitle } from "@/components/review/review-utils";
import type { Clarification } from "@/components/clients/types";

function ValueBlock({ fieldKey, value, schema, ctx }: { fieldKey: string | null; value: unknown; schema: FormSchema; ctx: AnswerContext }) {
  const found = findField(schema, fieldKey);
  return found && !fieldKey?.includes(".") ? <AnswerValue field={found.field} value={value} ctx={ctx} /> : <RawValue value={value} />;
}

function ResolveDialog({ clarification, onDone }: { clarification: Clarification; onDone: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const id = `resolve-note-${clarification.id}`;

  const submit = async () => {
    setPending(true);
    try {
      await api.post(`/clarifications/${clarification.id}/resolve`, { note: note.trim() || null });
      await onDone();
      toast.success("Clarification resolved.");
      setOpen(false);
      setNote("");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        Resolve
      </Button>
      <Dialog open={open} onOpenChange={(v) => !pending && setOpen(v)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Resolve clarification</DialogTitle>
            <DialogDescription>Mark this request as resolved. An optional note is added to the thread.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor={id}>Resolution note (optional)</Label>
            <Textarea id={id} rows={3} maxLength={5000} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" onClick={submit} disabled={pending}>
              {pending ? <Spinner /> : null}
              Resolve
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function CommentBox({ clarification, onDone }: { clarification: Clarification; onDone: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const id = `comment-${clarification.id}`;

  if (!open) {
    return (
      <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(true)}>
        <MessageSquare aria-hidden />
        Add internal comment
      </Button>
    );
  }

  const submit = async () => {
    if (!message.trim()) return;
    setPending(true);
    try {
      await api.post(`/clarifications/${clarification.id}/comments`, { message: message.trim() });
      await onDone();
      toast.success("Comment added.");
      setMessage("");
      setOpen(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="w-full space-y-2">
      <Label htmlFor={id}>Comment</Label>
      <Textarea id={id} rows={2} maxLength={5000} value={message} onChange={(e) => setMessage(e.target.value)} autoFocus />
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={submit} disabled={pending || !message.trim()}>
          {pending ? <Spinner /> : null}
          Add comment
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export function ClarificationList({
  clarifications,
  schema,
  ctx,
  canReview,
  onDone,
}: {
  clarifications: Clarification[];
  schema: FormSchema;
  ctx: AnswerContext;
  canReview: boolean;
  onDone: () => Promise<unknown>;
}) {
  if (!clarifications.length) {
    return (
      <EmptyState
        icon={MessageSquare}
        title="No clarification requests"
        description="Select questions on the Responses tab to ask the client for more detail."
      />
    );
  }

  return (
    <ul className="space-y-3">
      {clarifications.map((c) => {
        const active = c.status === "open" || c.status === "responded";
        return (
          <li key={c.id}>
            <Card>
              <CardHeader className="gap-2">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-0.5">
                    {c.field_key ? (
                      <a href={`#field-${c.field_key.split(".")[0]}`} className="text-sm font-medium underline-offset-4 hover:underline">
                        {c.field_label ?? c.field_key}
                      </a>
                    ) : (
                      <span className="text-sm font-medium">General request</span>
                    )}
                    <p className="text-xs text-muted-foreground">{sectionTitle(schema, c.section_key) ?? "Whole form"}</p>
                  </div>
                  <StatusBadge status={c.status} />
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="rounded-md bg-muted/60 p-3">
                  <p className="text-sm whitespace-pre-wrap">{c.message}</p>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Requested by {c.requester?.name ?? "a team member"} · {formatDateTime(c.created_at)}
                    {c.client_notified_at ? ` · Client emailed ${formatDateTime(c.client_notified_at)}` : " · Client not emailed"}
                  </p>
                </div>

                {c.previous_value && c.field_key ? (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-xs text-muted-foreground">Answer at the time of the request</summary>
                    <div className="mt-2">
                      <ValueBlock fieldKey={c.field_key} value={c.previous_value.value} schema={schema} ctx={ctx} />
                    </div>
                  </details>
                ) : null}

                {c.responses && c.responses.length ? (
                  <ol className="space-y-2 border-l pl-3" aria-label="Thread">
                    {c.responses.map((r) => (
                      <li key={r.id} className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">{r.responder_label ?? (r.responder_type === "client" ? "Client" : "Team")}</span>
                          <Badge variant="outline" className="font-normal">
                            {r.responder_type === "client" ? "Client response" : "Internal"}
                          </Badge>
                          <span>{formatDateTime(r.created_at)}</span>
                        </div>
                        {r.message ? <p className="text-sm whitespace-pre-wrap">{r.message}</p> : null}
                        {r.answer_value !== null && r.answer_value !== undefined ? (
                          <div className="rounded-md border p-2">
                            <p className="mb-1 text-xs text-muted-foreground">Updated answer</p>
                            <ValueBlock fieldKey={c.field_key} value={r.answer_value} schema={schema} ctx={ctx} />
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-xs text-muted-foreground">{c.status === "open" ? "Waiting for the client to respond." : "No replies."}</p>
                )}

                {c.resolved_at ? (
                  <p className="text-xs text-muted-foreground">
                    {c.status === "cancelled" ? "Cancelled" : "Resolved"} by {c.resolver?.name ?? "a team member"} · {formatDateTime(c.resolved_at)}
                  </p>
                ) : null}

                {canReview ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {active ? <ResolveDialog clarification={c} onDone={onDone} /> : null}
                    {active ? (
                      <ConfirmDialog
                        trigger={
                          <Button type="button" size="sm" variant="ghost">
                            Cancel request
                          </Button>
                        }
                        title="Cancel this clarification request?"
                        description="The client will no longer be asked about this question. If no other requests remain open, the form locks again as submitted."
                        confirmLabel="Cancel request"
                        cancelLabel="Keep request"
                        destructive
                        onConfirm={async () => {
                          try {
                            await api.post(`/clarifications/${c.id}/cancel`);
                            await onDone();
                            toast.success("Clarification request cancelled.");
                          } catch (e) {
                            toast.error(errorMessage(e));
                            throw e;
                          }
                        }}
                      />
                    ) : null}
                    <CommentBox clarification={c} onDone={onDone} />
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
