"use client";

import { useState } from "react";
import { MessageSquareIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { Clarification, ClarificationResponse } from "@/lib/forms/public-types";
import { findField } from "@/lib/forms/schema-utils";
import type { FormSchema } from "@/lib/types";
import type { FormNavigator } from "../form-renderer";

/** Open clarification requests from the team, each with a reply box. Shown at the top in changes_requested mode. */
export function ClarificationsPanel({
  formId,
  schema,
  clarifications,
  nav,
}: {
  formId: string;
  schema: FormSchema;
  clarifications: Clarification[];
  nav: FormNavigator;
}) {
  const [items, setItems] = useState(clarifications);
  if (!items.length) return null;

  return (
    <section aria-labelledby="clarifications-heading" className="mb-8 space-y-3 rounded-lg border border-warning/40 bg-warning/5 p-4">
      <div>
        <h2 id="clarifications-heading" className="flex items-center gap-2 text-sm font-medium">
          <MessageSquareIcon className="size-4 text-warning" aria-hidden />
          Our team asked for a few updates
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Only the questions listed here can be changed. Update them, reply if you like, then resubmit from the review step.
        </p>
      </div>
      <ul className="space-y-3">
        {items.map((c) => (
          <ClarificationItem
            key={c.id}
            formId={formId}
            clarification={c}
            schema={schema}
            nav={nav}
            onReplied={(r) => setItems((list) => list.map((x) => (x.id === c.id ? { ...x, responses: [...x.responses, r] } : x)))}
          />
        ))}
      </ul>
    </section>
  );
}

function ClarificationItem({
  formId,
  clarification: c,
  schema,
  nav,
  onReplied,
}: {
  formId: string;
  clarification: Clarification;
  schema: FormSchema;
  nav: FormNavigator;
  onReplied: (r: ClarificationResponse) => void;
}) {
  const [reply, setReply] = useState("");
  const [pending, setPending] = useState(false);
  const target = c.field_key ? findField(schema, c.field_key.split(".")[0] ?? "") : null;
  const sectionKey = target?.section.key ?? c.section_key;
  const section = sectionKey ? schema.sections.find((s) => s.key === sectionKey) : null;
  const label = c.field_label ?? target?.field.label ?? section?.title ?? "General";

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    try {
      const res = await api.post<{ data: ClarificationResponse }>(`/public/forms/${formId}/clarifications/${c.id}/reply`, { message: reply.trim() });
      onReplied(res.data);
      setReply("");
      toast.success("Reply sent");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <li className="space-y-2 rounded-md border bg-background p-3">
      <div className="flex flex-wrap items-center gap-2">
        {sectionKey ? (
          <Button type="button" variant="link" className="h-auto p-0 text-sm font-medium" onClick={() => nav.goTo(sectionKey, c.field_key ?? undefined)}>
            {label}
          </Button>
        ) : (
          <span className="text-sm font-medium">{label}</span>
        )}
        {c.status === "responded" ? <Badge variant="secondary">Replied</Badge> : <Badge variant="outline">Open</Badge>}
      </div>
      <p className="text-sm whitespace-pre-line">{c.message}</p>
      {c.responses.length ? (
        <ul className="space-y-1.5 border-l-2 pl-3">
          {c.responses.map((r, i) => (
            <li key={i} className="text-sm">
              <span className="text-xs text-muted-foreground">
                {r.from === "you" ? "You" : "Our team"} · {formatDateTime(r.created_at)}
              </span>
              <p className="whitespace-pre-line">{r.message}</p>
            </li>
          ))}
        </ul>
      ) : null}
      <form onSubmit={send} className="space-y-2">
        <Label htmlFor={`reply-${c.id}`} className="sr-only">
          Reply about {label}
        </Label>
        <Textarea id={`reply-${c.id}`} rows={2} placeholder="Add a reply (optional)" value={reply} maxLength={5000} onChange={(e) => setReply(e.target.value)} />
        <Button type="submit" size="sm" variant="outline" disabled={pending || !reply.trim()}>
          {pending ? <Spinner /> : null}
          Send reply
        </Button>
      </form>
    </li>
  );
}
