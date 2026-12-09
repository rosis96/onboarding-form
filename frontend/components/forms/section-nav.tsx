"use client";

import { AlertCircleIcon, CheckCircle2Icon, CircleIcon, ClipboardCheckIcon, PencilLineIcon } from "lucide-react";
import { sectionCompletion } from "@/lib/forms/schema-utils";
import type { Answers, FormSection } from "@/lib/types";
import { cn } from "@/lib/utils";

export const REVIEW_KEY = "__review__";

export type NavFlags = { errorSections: Set<string>; attentionSections: Set<string> };

export function SectionNav({
  sections,
  answers,
  current,
  onSelect,
  flags,
  reviewLabel,
}: {
  sections: FormSection[];
  answers: Answers;
  current: string;
  onSelect: (key: string) => void;
  flags: NavFlags;
  reviewLabel: string;
}) {
  return (
    <nav aria-label="Form sections">
      <ol className="space-y-0.5">
        {sections.map((s, i) => {
          const c = sectionCompletion(s, answers);
          const complete = c.required > 0 ? c.answered === c.required : false;
          const hasError = flags.errorSections.has(s.key);
          const attention = flags.attentionSections.has(s.key);
          const active = current === s.key;
          let status: string;
          let icon: React.ReactNode;
          if (hasError) {
            status = "has problems";
            icon = <AlertCircleIcon className="size-4 text-destructive" aria-hidden />;
          } else if (attention) {
            status = "needs your update";
            icon = <PencilLineIcon className="size-4 text-warning" aria-hidden />;
          } else if (complete) {
            status = "complete";
            icon = <CheckCircle2Icon className="size-4 text-success" aria-hidden />;
          } else {
            status = c.required ? `${c.answered} of ${c.required} required answered` : s.settings?.optional ? "optional" : "no required questions";
            icon = <CircleIcon className="size-4 text-muted-foreground/60" aria-hidden />;
          }
          return (
            <li key={s.key}>
              <button
                type="button"
                onClick={() => onSelect(s.key)}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "relative flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  active && "bg-secondary font-medium",
                )}
              >
                {active ? <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-(--brand)" aria-hidden /> : null}
                <span className="mt-0.5 shrink-0">{icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">
                    <span className="sr-only">Step {i + 1}: </span>
                    {s.title}
                  </span>
                  <span className="block text-xs font-normal text-muted-foreground">
                    {hasError || attention ? status : c.required ? `${c.answered}/${c.required}` : s.settings?.optional ? "Optional" : " "}
                  </span>
                  <span className="sr-only">, {status}</span>
                </span>
              </button>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={() => onSelect(REVIEW_KEY)}
            aria-current={current === REVIEW_KEY ? "step" : undefined}
            className={cn(
              "relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              current === REVIEW_KEY && "bg-secondary font-medium",
            )}
          >
            {current === REVIEW_KEY ? <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-(--brand)" aria-hidden /> : null}
            <ClipboardCheckIcon className="size-4 text-muted-foreground" aria-hidden />
            {reviewLabel}
          </button>
        </li>
      </ol>
    </nav>
  );
}
