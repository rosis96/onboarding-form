"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftIcon, ArrowRightIcon, ListIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { ScenarioTemplate } from "@/lib/forms/public-types";
import { fieldDomId, findField, overallCompletion, visibleSections } from "@/lib/forms/schema-utils";
import type { Answers, FileSummary, FormSchema } from "@/lib/types";
import { FieldList } from "./field-list";
import { FormRuntimeProvider, type FormAdapter, type FormRuntime } from "./runtime";
import { REVIEW_KEY, SectionNav } from "./section-nav";

export type FormNavigator = { goTo: (sectionKey: string, path?: string) => void; current: string };

export type FormRendererProps = {
  schema: FormSchema;
  answers: Answers;
  onChange: (key: string, value: unknown) => void;
  adapter: FormAdapter;
  errors?: Record<string, string[]>;
  canEdit?: (fieldKey: string, sectionKey: string) => boolean;
  files?: Record<string, FileSummary>;
  registerFile?: (file: FileSummary) => void;
  scenarioTemplates?: ScenarioTemplate[];
  calendarResult?: string | null;
  initialSection?: string | null;
  onSectionChange?: (key: string) => void;
  brandColor?: string | null;
  /** Rendered above the step content (e.g. clarification requests, status notices). */
  renderBanner?: (nav: FormNavigator) => React.ReactNode;
  /** Rendered as the final "review" step. */
  renderReview: (nav: FormNavigator) => React.ReactNode;
  reviewLabel?: string;
  /** Sections that need the person's attention (e.g. clarification). */
  attentionSections?: Set<string>;
  /** Optional element rendered at the very top (branding/autosave bar). */
  topBar?: React.ReactNode;
};

const EMPTY_ERRORS: Record<string, string[]> = {};
const EMPTY_FILES: Record<string, FileSummary> = {};
const EMPTY_SET = new Set<string>();

/**
 * Multi-step renderer shared by the live client form and the builder preview. It owns step navigation,
 * focus management and the "Show more" state; values and persistence belong to the caller.
 */
export function FormRenderer({
  schema,
  answers,
  onChange,
  adapter,
  errors = EMPTY_ERRORS,
  canEdit,
  files = EMPTY_FILES,
  registerFile,
  scenarioTemplates = [],
  calendarResult = null,
  initialSection,
  onSectionChange,
  brandColor,
  renderBanner,
  renderReview,
  reviewLabel = "Review and submit",
  attentionSections = EMPTY_SET,
  topBar,
}: FormRendererProps) {
  const sections = visibleSections(schema, answers);
  const [requested, setRequested] = useState<string>(() => initialSection ?? sections[0]?.key ?? REVIEW_KEY);
  const current = requested === REVIEW_KEY || sections.some((s) => s.key === requested) ? requested : (sections[0]?.key ?? REVIEW_KEY);
  const index = current === REVIEW_KEY ? sections.length : sections.findIndex((s) => s.key === current);
  const section = current === REVIEW_KEY ? null : sections[index];
  const [advancedOpen, setAdvanced] = useState<Record<string, boolean>>({});
  const [sheetOpen, setSheetOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ path: string | null; tick: number }>({ path: null, tick: 0 });
  const headingRef = useRef<HTMLHeadingElement>(null);

  const goTo = useCallback(
    (key: string, path?: string) => {
      if (path) {
        const top = findField(schema, path.split(".")[0] ?? "");
        if (top?.field.visibility === "advanced") setAdvanced((a) => ({ ...a, [top.section.key]: true }));
      }
      setRequested(key);
      setSheetOpen(false);
      setFocusRequest((f) => ({ path: path ?? null, tick: f.tick + 1 }));
      onSectionChange?.(key);
    },
    [schema, onSectionChange],
  );

  // Focus management: move focus to the step heading, or to a specific question when jumping to it.
  useEffect(() => {
    // Initial render: leave focus alone (tick 0). Strict Mode re-runs effects, so no "mounted" ref here.
    if (focusRequest.tick === 0) return;
    const path = focusRequest.path;
    const run = () => {
      if (path) {
        const byId = document.getElementById(fieldDomId(path));
        const wrapper = document.querySelector<HTMLElement>(`[data-field-path="${CSS.escape(path)}"]`) ?? document.querySelector<HTMLElement>(`[data-field-path="${CSS.escape(path.split(".")[0] ?? "")}"]`);
        const target =
          byId ?? wrapper?.querySelector<HTMLElement>("input:not([type=hidden]):not(.sr-only), textarea, button, [tabindex]:not([tabindex='-1'])") ?? null;
        (wrapper ?? byId)?.scrollIntoView({ block: "center", behavior: "smooth" });
        if (target) {
          target.focus({ preventScroll: true });
          return;
        }
      }
      window.scrollTo({ top: 0 });
      headingRef.current?.focus({ preventScroll: true });
    };
    const id = requestAnimationFrame(run);
    return () => cancelAnimationFrame(id);
  }, [current, focusRequest]);

  const runtime: FormRuntime = useMemo(
    () => ({
      adapter,
      schema,
      answers,
      setValue: onChange,
      errors,
      canEdit: canEdit ?? (() => true),
      files,
      registerFile: registerFile ?? (() => undefined),
      scenarioTemplates,
      calendarResult,
      advancedOpen,
      setAdvancedOpen: (id, open) => setAdvanced((a) => ({ ...a, [id]: open })),
    }),
    [adapter, schema, answers, onChange, errors, canEdit, files, registerFile, scenarioTemplates, calendarResult, advancedOpen],
  );

  const errorSections = useMemo(() => {
    const set = new Set<string>();
    for (const key of Object.keys(errors)) {
      const found = findField(schema, key.split(".")[0] ?? "");
      if (found) set.add(found.section.key);
    }
    return set;
  }, [errors, schema]);

  const nav: FormNavigator = { goTo, current };
  const percent = overallCompletion(schema, answers);
  const totalSteps = sections.length + 1;
  const stepTitle = section?.title ?? reviewLabel;
  const navList = (
    <SectionNav
      sections={sections}
      answers={answers}
      current={current}
      onSelect={(k) => goTo(k)}
      flags={{ errorSections, attentionSections }}
      reviewLabel={reviewLabel}
    />
  );

  return (
    <FormRuntimeProvider value={runtime}>
      <div style={{ "--brand": brandColor ?? "var(--primary)" } as React.CSSProperties} className="min-h-full">
        <a
          href="#form-step-heading"
          className="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm font-medium shadow focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:ring-2 focus:ring-ring"
          onClick={(e) => {
            e.preventDefault();
            headingRef.current?.focus();
          }}
        >
          Skip to form
        </a>
        {topBar}
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
          <aside className="hidden lg:block">
            <div className="sticky top-20 space-y-4 py-8">
              <ProgressBar percent={percent} />
              {navList}
            </div>
          </aside>

          <main id="form-main" className="mx-auto w-full max-w-[640px] min-w-0 pt-4 pb-16 lg:pt-8">
            {/* Mobile step header */}
            <div className="mb-5 space-y-2 lg:hidden">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Step {index + 1} of {totalSteps}
                </p>
                <Button type="button" variant="outline" size="sm" onClick={() => setSheetOpen(true)} aria-haspopup="dialog">
                  <ListIcon aria-hidden />
                  Sections
                </Button>
              </div>
              <ProgressBar percent={percent} />
            </div>

            {renderBanner?.(nav)}

            <div className="mb-6 space-y-1">
              <h2 id="form-step-heading" ref={headingRef} tabIndex={-1} className="text-xl font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {stepTitle}
              </h2>
              {section?.description ? <p className="text-sm whitespace-pre-line text-muted-foreground">{section.description}</p> : null}
              {section?.settings?.optional ? <p className="text-xs text-muted-foreground">This section is optional.</p> : null}
            </div>

            {section ? (
              <FieldList
                key={section.key}
                fields={section.fields}
                values={answers}
                onFieldChange={onChange}
                pathPrefix=""
                fileKeyPrefix=""
                context={answers}
                isDisabled={(f) => !(canEdit ? canEdit(f.key, section.key) : true)}
                advancedId={section.key}
              />
            ) : (
              renderReview(nav)
            )}

            {section ? (
              <div className="mt-10 flex items-center justify-between gap-3 border-t pt-5">
                <Button type="button" variant="outline" disabled={index <= 0} onClick={() => goTo(sections[index - 1]!.key)}>
                  <ArrowLeftIcon aria-hidden />
                  Previous
                </Button>
                <Button
                  type="button"
                  onClick={() => goTo(index + 1 < sections.length ? sections[index + 1]!.key : REVIEW_KEY)}
                >
                  {index + 1 < sections.length ? "Continue" : reviewLabel}
                  <ArrowRightIcon aria-hidden />
                </Button>
              </div>
            ) : null}
          </main>
        </div>

        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent side="left" className="w-[85vw] max-w-sm overflow-y-auto">
            <SheetHeader>
              <SheetTitle>Sections</SheetTitle>
              <SheetDescription>{percent}% of required questions answered</SheetDescription>
            </SheetHeader>
            <div className="px-3 pb-6">{navList}</div>
          </SheetContent>
        </Sheet>
      </div>
    </FormRuntimeProvider>
  );
}

export function ProgressBar({ percent }: { percent: number }) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className="space-y-1">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-label="Required questions answered"
        className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
      >
        <div className="h-full rounded-full bg-(--brand) transition-[width]" style={{ width: `${value}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">{value}% complete</p>
    </div>
  );
}
