"use client";

import { MessageSquareWarning } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusBadge } from "@/components/app/status-badge";
import { formatDateTime } from "@/lib/format";
import { passes } from "@/lib/forms/conditions";
import type { FormField, FormSection } from "@/lib/types";
import { AnswerValue, type AnswerContext } from "@/components/review/answer-value";
import { answerableFields } from "@/components/review/review-utils";
import type { SectionReview } from "@/components/clients/types";

const REVIEW_LABELS: Record<string, string> = { pending: "Not reviewed", reviewed: "Reviewed", approved: "Approved", flagged: "Needs changes" };

export function FieldBadges({ field, hidden, changed, openClarifications }: { field: FormField; hidden?: boolean; changed?: boolean; openClarifications?: number }) {
  const sensitive = field.sensitivity === "confidential" || field.sensitivity === "restricted";
  return (
    <>
      {field.required ? <Badge variant="outline" className="font-normal">Required</Badge> : null}
      {sensitive ? (
        <Badge variant="outline" className="border-warning/30 bg-warning/10 font-normal text-warning">
          Internal / {field.sensitivity}
        </Badge>
      ) : null}
      {field.visibility === "advanced" ? <Badge variant="outline" className="font-normal">Advanced (under “Show more”)</Badge> : null}
      {field.export_visible === false ? <Badge variant="outline" className="font-normal">Not exported</Badge> : null}
      {hidden ? <Badge variant="outline" className="font-normal text-muted-foreground">Hidden by conditions</Badge> : null}
      {changed ? <Badge variant="outline" className="border-info/30 bg-info/10 font-normal text-info">Changed in latest revision</Badge> : null}
      {openClarifications ? (
        <Badge variant="outline" className="border-warning/30 bg-warning/10 font-normal text-warning">
          <MessageSquareWarning aria-hidden />
          {openClarifications} open clarification{openClarifications === 1 ? "" : "s"}
        </Badge>
      ) : null}
    </>
  );
}

export function SectionAnswers({
  section,
  ctx,
  review,
  actions,
  changedKeys,
  openByField,
  selection,
  onToggleField,
  idPrefix = "field-",
}: {
  section: FormSection;
  ctx: AnswerContext;
  review?: SectionReview;
  actions?: React.ReactNode;
  changedKeys?: Set<string>;
  openByField?: Record<string, number>;
  /** When provided, fields get a checkbox for selecting them (clarification requests). */
  selection?: Record<string, string>;
  onToggleField?: (fieldKey: string, sectionKey: string) => void;
  idPrefix?: string | null;
}) {
  const sectionHidden = !passes(section.conditions, ctx.answers);
  const fields = answerableFields(section.fields);
  const displayFields = section.fields.filter((f) => !f.archived);

  return (
    <Card id={idPrefix ? `section-${section.key}` : undefined} className="scroll-mt-20">
      <CardHeader className="gap-2">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <CardTitle className="flex flex-wrap items-center gap-2 text-base font-medium">
              {section.title}
              {section.settings?.optional ? <Badge variant="outline" className="font-normal">Optional</Badge> : null}
              {sectionHidden ? <Badge variant="outline" className="font-normal text-muted-foreground">Hidden by conditions</Badge> : null}
            </CardTitle>
            {section.description ? <CardDescription className="whitespace-pre-wrap">{section.description}</CardDescription> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
        {review ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <StatusBadge status={review.status === "flagged" ? "changes_requested" : review.status === "pending" ? "not_started" : review.status} label={REVIEW_LABELS[review.status] ?? review.status} />
            {review.reviewer ? <span>by {review.reviewer.name}</span> : null}
            {review.reviewed_at ? <span>{formatDateTime(review.reviewed_at)}</span> : null}
            {review.comment ? <p className="w-full text-sm whitespace-pre-wrap text-foreground">“{review.comment}”</p> : null}
          </div>
        ) : null}
      </CardHeader>
      <CardContent className={sectionHidden ? "opacity-60" : undefined}>
        {fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">This section has no questions.</p>
        ) : (
          <div className="divide-y">
            {displayFields.map((field) => {
              if (field.type === "heading") {
                return (
                  <h3 key={field.uid || field.key} className="pt-4 pb-1 text-sm font-medium first:pt-0">
                    {field.label}
                  </h3>
                );
              }
              if (field.type === "info") return null;
              const hidden = sectionHidden || !passes(field.conditions, ctx.answers);
              const selectable = !!selection && !!onToggleField;
              const checked = !!selection?.[field.key];
              const checkboxId = `select-${section.key}-${field.key}`;
              return (
                <div
                  key={field.uid || field.key}
                  id={idPrefix ? `${idPrefix}${field.key}` : undefined}
                  className={`flex scroll-mt-20 gap-3 py-3 first:pt-0 last:pb-0 target:bg-warning/5 ${hidden ? "opacity-60" : ""}`}
                >
                  {selectable ? (
                    <Checkbox
                      id={checkboxId}
                      className="mt-0.5"
                      checked={checked}
                      onCheckedChange={() => onToggleField!(field.key, section.key)}
                      aria-label={`Select “${field.label}” for a clarification request`}
                    />
                  ) : null}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-medium text-foreground">{field.label}</span>
                      <FieldBadges field={field} hidden={hidden} changed={changedKeys?.has(field.key)} openClarifications={openByField?.[field.key]} />
                    </div>
                    {field.description ? <p className="text-xs whitespace-pre-wrap text-muted-foreground">{field.description}</p> : null}
                    <AnswerValue field={field} value={ctx.answers[field.key]} ctx={ctx} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
