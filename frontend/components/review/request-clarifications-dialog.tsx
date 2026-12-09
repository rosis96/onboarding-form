"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { FormSchema } from "@/lib/types";
import { findField, sectionTitle } from "@/components/review/review-utils";

export function RequestClarificationsDialog({
  open,
  onOpenChange,
  submissionId,
  schema,
  selection,
  hasPrimaryEmail,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  submissionId: string;
  schema: FormSchema;
  /** fieldKey -> sectionKey */
  selection: Record<string, string>;
  hasPrimaryEmail: boolean;
  onDone: () => Promise<unknown>;
}) {
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [notify, setNotify] = useState(true);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const keys = Object.keys(selection);

  const submit = async () => {
    const missing: Record<string, string> = {};
    keys.forEach((k) => {
      if (!(messages[k] ?? "").trim()) missing[k] = "Write a message for this question.";
    });
    setErrors(missing);
    if (Object.keys(missing).length) return;

    setPending(true);
    try {
      await api.post(`/submissions/${submissionId}/clarifications`, {
        items: keys.map((k) => ({ field_key: k, section_key: selection[k], message: messages[k]!.trim() })),
        notify,
      });
      await onDone();
      toast.success(
        `${keys.length} clarification request${keys.length === 1 ? "" : "s"} sent. The form is now open for changes on ${keys.length === 1 ? "that question" : "those questions"}.`,
      );
      setMessages({});
      onOpenChange(false);
    } catch (e) {
      if (e instanceof ApiError && e.errors) {
        const mapped: Record<string, string> = {};
        Object.entries(e.errors).forEach(([path, msgs]) => {
          const m = /^items\.(\d+)\./.exec(path);
          if (m && keys[Number(m[1])]) mapped[keys[Number(m[1])]!] = msgs[0]!;
        });
        setErrors(mapped);
      }
      toast.error(errorMessage(e));
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !pending && onOpenChange(v)}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Request clarification</DialogTitle>
          <DialogDescription>
            The form will move to “Changes requested” and only these questions become editable for the client. Their previous answers are kept in the revision
            history.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {keys.map((k) => {
            const found = findField(schema, k);
            const id = `clar-msg-${k}`;
            const err = errors[k];
            return (
              <div key={k} className="space-y-1.5">
                <Label htmlFor={id} className="flex flex-col items-start gap-0.5">
                  <span>{found?.field.label ?? k}</span>
                  <span className="text-xs font-normal text-muted-foreground">{sectionTitle(schema, selection[k])}</span>
                </Label>
                <Textarea
                  id={id}
                  rows={3}
                  maxLength={5000}
                  value={messages[k] ?? ""}
                  aria-invalid={!!err}
                  aria-describedby={err ? `${id}-error` : undefined}
                  placeholder="e.g. Could you provide more specific results from your manufacturing case study?"
                  onChange={(e) => setMessages((m) => ({ ...m, [k]: e.target.value }))}
                />
                {err ? (
                  <p id={`${id}-error`} className="text-sm text-destructive">
                    {err}
                  </p>
                ) : null}
              </div>
            );
          })}
          <div className="flex items-start gap-2">
            <Checkbox id="clar-notify" checked={notify} onCheckedChange={(v) => setNotify(v === true)} disabled={!hasPrimaryEmail} />
            <Label htmlFor="clar-notify" className="flex flex-col items-start gap-0.5 font-normal">
              <span>Email the client about these requests</span>
              <span className="text-xs text-muted-foreground">
                {hasPrimaryEmail ? "Sent to the primary contact with a link to the form." : "No primary contact email is set, so no email can be sent."}
              </span>
            </Label>
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button type="button" onClick={submit} disabled={pending || keys.length === 0}>
            {pending ? <Spinner /> : null}
            Send {keys.length} request{keys.length === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
