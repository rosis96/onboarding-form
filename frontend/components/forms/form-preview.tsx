"use client";

import { useCallback, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { visibleSections } from "@/lib/forms/schema-utils";
import type { Answers, FormSchema } from "@/lib/types";
import { SectionSummary } from "./answer-summary";
import { FormRenderer } from "./form-renderer";
import { previewAdapter } from "./runtime";

/**
 * Builder preview: the same renderer as the live client form, with local state only. No API calls and no
 * autosave; file, CSV, blocklist and calendar questions show an "Available in the live form" placeholder.
 */
export function FormPreview({ schema }: { schema: FormSchema }) {
  const [answers, setAnswers] = useState<Answers>({});
  const onChange = useCallback((key: string, value: unknown) => {
    setAnswers((a) => {
      const next = { ...a };
      if (value === null || value === undefined) delete next[key];
      else next[key] = value;
      return next;
    });
  }, []);

  return (
    <div className="rounded-lg border bg-background">
      <div className="border-b px-4 py-3">
        <p className="text-sm font-medium">{schema.title || "Untitled form"}</p>
        {schema.description ? <p className="mt-0.5 text-sm whitespace-pre-line text-muted-foreground">{schema.description}</p> : null}
        <p className="mt-1 text-xs text-muted-foreground">Preview: answers are not saved.</p>
      </div>
      {(schema.sections ?? []).length === 0 ? (
        <p className="p-6 text-sm text-muted-foreground">Add a section to preview the form.</p>
      ) : (
        <FormRenderer
          schema={schema}
          answers={answers}
          onChange={onChange}
          adapter={previewAdapter}
          renderReview={(nav) => (
            <div className="space-y-4">
              {schema.settings?.review_intro ? <p className="text-sm whitespace-pre-line text-muted-foreground">{schema.settings.review_intro}</p> : null}
              {visibleSections(schema, answers).map((s) => (
                <SectionSummary key={s.key} section={s} answers={answers} onEdit={() => nav.goTo(s.key)} />
              ))}
              <Alert>
                <AlertDescription>In the live form, the client submits from here.</AlertDescription>
              </Alert>
            </div>
          )}
        />
      )}
    </div>
  );
}
