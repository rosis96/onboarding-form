"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircleIcon, CheckCircle2Icon, RefreshCwIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { api, errorMessage } from "@/lib/api";
import type { ValidateResult } from "@/lib/forms/public-types";
import { findField, labelForPath, visibleSections } from "@/lib/forms/schema-utils";
import type { Answers, FormSchema } from "@/lib/types";
import { SectionSummary } from "../answer-summary";
import type { FormNavigator } from "../form-renderer";

/**
 * Final review: flushes autosave, asks the server to validate (`POST /validate`), lists missing required
 * answers and other problems as links to the question, and shows every visible answer with Edit links.
 */
export function ReviewStep({
  formId,
  schema,
  answers,
  nav,
  flush,
  onErrors,
  onSubmit,
  submitting,
  resubmit,
  canSubmit,
}: {
  formId: string;
  schema: FormSchema;
  answers: Answers;
  nav: FormNavigator;
  flush: () => Promise<void>;
  onErrors: (errors: Record<string, string[]>) => void;
  onSubmit: () => void;
  submitting: boolean;
  resubmit: boolean;
  canSubmit: boolean;
}) {
  const [tick, setTick] = useState(0);
  const check = useQuery({
    queryKey: ["public-form", formId, "validate", tick],
    queryFn: async () => {
      await flush();
      const res = await api.post<{ data: ValidateResult }>(`/public/forms/${formId}/validate`);
      onErrors(res.data.errors);
      return res.data;
    },
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const result = check.data;
  const missingKeys = new Set(result?.completion.missing.map((m) => m.field) ?? []);
  const missingSectionKeys = new Map<string, Set<string>>();
  for (const m of result?.completion.missing ?? []) {
    if (!missingSectionKeys.has(m.section)) missingSectionKeys.set(m.section, new Set());
    missingSectionKeys.get(m.section)!.add(m.field);
  }
  // Errors that are not simply "required" on a missing field.
  const otherErrors = Object.entries(result?.errors ?? {}).filter(([path]) => !missingKeys.has(path));

  return (
    <div className="space-y-6">
      {schema.settings?.review_intro ? <p className="text-sm whitespace-pre-line text-muted-foreground">{schema.settings.review_intro}</p> : null}

      {check.isPending ? (
        <div className="space-y-2" aria-busy="true">
          <span className="sr-only" role="status">
            Checking your answers…
          </span>
          <Skeleton className="h-16 w-full" />
        </div>
      ) : check.error ? (
        <Alert variant="destructive">
          <AlertCircleIcon aria-hidden />
          <AlertTitle>We could not check your answers</AlertTitle>
          <AlertDescription>
            <p>{errorMessage(check.error)}</p>
            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setTick((t) => t + 1)}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : result ? (
        result.valid ? (
          <Alert>
            <CheckCircle2Icon className="text-success" aria-hidden />
            <AlertTitle>Everything required is answered</AlertTitle>
            <AlertDescription>Review your answers below, then {resubmit ? "resubmit" : "submit"}.</AlertDescription>
          </Alert>
        ) : (
          <div className="space-y-3 rounded-lg border border-destructive/40 p-4" role="region" aria-labelledby="review-problems">
            <h3 id="review-problems" className="flex items-center gap-2 text-sm font-medium text-destructive">
              <AlertCircleIcon className="size-4" aria-hidden />
              {result.completion.missing.length
                ? `${result.completion.missing.length} required ${result.completion.missing.length === 1 ? "answer is" : "answers are"} missing`
                : "Some answers need attention"}
            </h3>
            {result.completion.missing.length ? (
              <ul className="space-y-1 text-sm">
                {result.completion.missing.map((m) => (
                  <li key={`${m.section}.${m.field}`}>
                    <button
                      type="button"
                      className="text-left underline underline-offset-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      onClick={() => nav.goTo(m.section, m.field)}
                    >
                      {m.label}
                    </button>
                    <span className="text-muted-foreground"> · {schema.sections.find((s) => s.key === m.section)?.title}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {otherErrors.length ? (
              <ul className="space-y-1 text-sm">
                {otherErrors.map(([path, messages]) => {
                  const section = findField(schema, path.split(".")[0] ?? "")?.section.key;
                  return (
                    <li key={path}>
                      {section ? (
                        <button
                          type="button"
                          className="text-left underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                          onClick={() => nav.goTo(section, path)}
                        >
                          {labelForPath(schema, path)}
                        </button>
                      ) : (
                        <span>{labelForPath(schema, path)}</span>
                      )}
                      <span className="text-muted-foreground">: {messages[0]}</span>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        )
      ) : null}

      <div className="space-y-3">
        {visibleSections(schema, answers).map((s) => (
          <SectionSummary key={s.key} section={s} answers={answers} onEdit={() => nav.goTo(s.key)} missing={missingSectionKeys.get(s.key)} />
        ))}
      </div>

      <div className="flex flex-col-reverse gap-2 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
        <Button type="button" variant="ghost" onClick={() => setTick((t) => t + 1)} disabled={check.isFetching}>
          <RefreshCwIcon aria-hidden />
          Check again
        </Button>
        <Button type="button" size="lg" onClick={onSubmit} disabled={!canSubmit || submitting || check.isFetching || !result?.valid}>
          {submitting ? <Spinner /> : null}
          {resubmit ? "Resubmit for review" : "Submit"}
        </Button>
      </div>
      {result && !result.valid ? (
        <p className="text-right text-xs text-muted-foreground">Answer the questions listed above to enable submission.</p>
      ) : null}
    </div>
  );
}
