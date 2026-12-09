"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertCircleIcon, LockIcon, LogOutIcon } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { AutosaveQueue, type AutosaveStatus } from "@/lib/forms/autosave";
import type { CsvParseResult, PatchResult, PublicForm, SubmitResult } from "@/lib/forms/public-types";
import { safeColor, visibleSections } from "@/lib/forms/schema-utils";
import { sessionHandoff } from "@/lib/forms/session-handoff";
import type { Answers, FileSummary } from "@/lib/types";
import { SectionSummary } from "../answer-summary";
import { FormRenderer } from "../form-renderer";
import type { FormAdapter } from "../runtime";
import { REVIEW_KEY } from "../section-nav";
import { AutosaveIndicator } from "./autosave-indicator";
import { ClarificationsPanel } from "./clarifications-panel";
import { OtpStep } from "./otp-step";
import { ReviewStep } from "./review-step";
import { BrandMark, ConfirmationScreen, LoadingScreen, SavedExitScreen, SessionExpiredScreen, StatusScreen } from "./session-screens";

function stripNulls(a: Answers): Answers {
  return Object.fromEntries(Object.entries(a).filter(([, v]) => v !== null && v !== undefined));
}

function normalizeFiles(files: PublicForm["files"]): Record<string, FileSummary> {
  if (Array.isArray(files)) return Object.fromEntries(files.map((f) => [f.id, f]));
  return files ?? {};
}

/** Entry point for /forms/session/[formId]: loads the form and handles OTP / expired sessions. */
export function FormSessionPage({ formId }: { formId: string }) {
  const [handoff] = useState(() => sessionHandoff(formId));
  const [lost, setLost] = useState(false);
  const [mount, setMount] = useState<{ n: number; requeue: Answers | null }>({ n: 0, requeue: null });
  const query = useQuery({
    queryKey: ["public-form", formId],
    queryFn: () => api.get<{ data: PublicForm }>(`/public/forms/${formId}`).then((r) => r.data),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: Infinity,
  });

  const reload = useCallback(
    async (requeue: Answers | null) => {
      const res = await query.refetch();
      if (!res.error) setMount((m) => ({ n: m.n + 1, requeue }));
    },
    [query],
  );

  const onSessionLost = useCallback(
    (e: ApiError) => {
      if (e.code === "otp_required") void query.refetch();
      else setLost(true);
    },
    [query],
  );

  const branding = query.data?.branding ?? handoff?.branding ?? null;

  if (lost) return <SessionExpiredScreen branding={branding} />;
  if (query.isPending) return <LoadingScreen />;
  if (query.error) {
    const e = query.error;
    if (e instanceof ApiError && e.status === 401) return <SessionExpiredScreen branding={branding} />;
    if (e instanceof ApiError && e.status === 403 && e.code === "otp_required") {
      return (
        <OtpStep
          formId={formId}
          sentTo={handoff?.otp_sent_to ?? null}
          branding={branding}
          onVerified={() => void query.refetch()}
          onSessionLost={() => setLost(true)}
        />
      );
    }
    return (
      <StatusScreen
        branding={branding}
        icon={<AlertCircleIcon className="size-5 text-destructive" aria-hidden />}
        title="We could not load your form"
        actions={
          <Button type="button" onClick={() => void query.refetch()} disabled={query.isFetching}>
            {query.isFetching ? <Spinner /> : null}
            Try again
          </Button>
        }
      >
        <p>{errorMessage(e)}</p>
      </StatusScreen>
    );
  }

  return <FormSession key={mount.n} data={query.data} requeue={mount.requeue} reload={reload} onSessionLost={onSessionLost} />;
}

function FormSession({
  data,
  requeue,
  reload,
  onSessionLost,
}: {
  data: PublicForm;
  requeue: Answers | null;
  reload: (requeue: Answers | null) => Promise<void>;
  onSessionLost: (e: ApiError) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [calendarResult] = useState(() => searchParams.get("calendar"));
  const formId = data.id;
  const schema = data.schema;
  const editable = data.editable;
  const mode = editable.mode;

  const [answers, setAnswers] = useState<Answers>(() => stripNulls({ ...data.answers, ...(requeue ?? {}) }));
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [files, setFiles] = useState(() => normalizeFiles(data.files));
  const [saveStatus, setSaveStatus] = useState<AutosaveStatus>({ state: "idle", savedAt: data.saved_at });
  const [conflict, setConflict] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [screen, setScreen] = useState<"form" | "exit" | "done">("form");
  const [confirmation, setConfirmation] = useState<SubmitResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [exiting, setExiting] = useState(false);

  const [queue] = useState(
    () =>
      new AutosaveQueue({
        send: (payload) => api.patch<{ data: PatchResult }>(`/public/forms/${formId}/answers`, payload).then((r) => r.data),
        version: data.lock_version,
        delayMs: Math.max(1, data.autosave_seconds || 2) * 1000,
        savedAt: data.saved_at,
        initialPending: requeue,
        onStatus: setSaveStatus,
        onSaved: () => undefined,
        onConflict: () => setConflict(true),
        onLocked: (e) => {
          toast.error(e.message || "This form can no longer be edited.");
          void reload(null);
        },
        onInvalid: (errs) => setErrors((prev) => ({ ...prev, ...errs })),
        onSessionLost,
      }),
  );

  useEffect(() => {
    queue.setSection(data.last_section_key);
    queue.start();
    return () => queue.dispose();
  }, [queue, data.last_section_key]);

  // Remove ?calendar=… from the address bar once read.
  useEffect(() => {
    if (calendarResult) router.replace(pathname, { scroll: false });
  }, [calendarResult, pathname, router]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (queue.hasUnsaved()) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [queue]);

  useEffect(() => {
    document.title = `${schema.title || "Form"} · ${data.branding?.company_name || "Revcadence"}`;
  }, [schema.title, data.branding?.company_name]);

  const canEdit = useCallback(
    (fieldKey: string, sectionKey: string) =>
      mode === "all" || (mode === "fields" && (editable.fields.includes(fieldKey) || editable.sections.includes(sectionKey))),
    [mode, editable.fields, editable.sections],
  );

  const onChange = useCallback(
    (key: string, value: unknown) => {
      setAnswers((a) => {
        const next = { ...a };
        if (value === null || value === undefined) delete next[key];
        else next[key] = value;
        return next;
      });
      setErrors((e) => {
        const stale = Object.keys(e).filter((k) => k === key || k.startsWith(`${key}.`));
        if (!stale.length) return e;
        const next = { ...e };
        stale.forEach((k) => delete next[k]);
        return next;
      });
      queue.set(key, value ?? null);
    },
    [queue],
  );

  const registerFile = useCallback((f: FileSummary) => setFiles((fs) => ({ ...fs, [f.id]: f })), []);

  const adapter: FormAdapter = useMemo(
    () => ({
      mode: "live",
      formId,
      uploadFile: async (file, fieldKey) => {
        const body = new FormData();
        body.append("file", file);
        body.append("field_key", fieldKey);
        return (await api.post<{ data: FileSummary }>(`/public/forms/${formId}/files`, body)).data;
      },
      deleteFile: async (id) => {
        await api.delete(`/public/forms/${formId}/files/${id}`);
      },
      fileUrl: async (id) => (await api.get<{ data: { url: string } }>(`/public/forms/${formId}/files/${id}/url`, { inline: 1 })).data.url,
      parseCsv: async (fileId, fieldKey) =>
        (await api.post<{ data: CsvParseResult }>(`/public/forms/${formId}/csv-parse`, { file_id: fileId, field_key: fieldKey })).data,
      flush: () => queue.flush(),
    }),
    [formId, queue],
  );

  const saveAndExit = async () => {
    setExiting(true);
    try {
      await queue.flush();
      // End this browser session; the emailed link opens a fresh one.
      await api.delete(`/public/forms/${formId}/session`).catch(() => undefined);
      queue.dispose();
      setScreen("exit");
    } catch {
      toast.error("We could not save your latest changes. Check your connection and try again.");
    } finally {
      setExiting(false);
    }
  };

  const submit = async () => {
    setSubmitting(true);
    try {
      await queue.flush();
      const res = await api.post<{ data: SubmitResult }>(`/public/forms/${formId}/submit`, { lock_version: queue.version });
      queue.dispose();
      setConfirmation(res.data);
      setScreen("done");
      window.scrollTo({ top: 0 });
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 422) {
          setErrors(e.errors);
          toast.error("Some answers need attention before you can submit.");
        } else if (e.status === 409) {
          setConflict(true);
        } else if (e.status === 423) {
          toast.error(e.message);
          void reload(null);
        } else if (e.status === 401 || e.code === "otp_required") {
          onSessionLost(e);
        } else {
          toast.error(errorMessage(e));
        }
      } else {
        toast.error(errorMessage(e));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const resolveConflict = async (keepMine: boolean) => {
    setResolving(true);
    try {
      await reload(keepMine ? queue.unsavedValues() : null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setResolving(false);
    }
  };

  const attentionSections = useMemo(() => {
    const set = new Set<string>(mode === "fields" ? editable.sections : []);
    if (mode === "fields") {
      for (const s of schema.sections) if (s.fields.some((f) => editable.fields.includes(f.key))) set.add(s.key);
    }
    return set;
  }, [mode, editable.sections, editable.fields, schema.sections]);

  const brandColor = safeColor(data.branding?.primary_color);

  if (screen === "exit") return <SavedExitScreen branding={data.branding} savedAt={saveStatus.savedAt} />;
  if (screen === "done" && confirmation) {
    return (
      <ConfirmationScreen
        branding={data.branding}
        title={confirmation.confirmation.title}
        message={confirmation.confirmation.message}
        nextFormUrl={confirmation.next_form_url}
      />
    );
  }

  const integrationSection = calendarResult
    ? schema.sections.find((s) => s.fields.some((f) => f.type === "integration"))?.key
    : undefined;
  const firstAttention = schema.sections.find((s) => attentionSections.has(s.key))?.key;
  const initialSection =
    mode === "none" ? REVIEW_KEY : (integrationSection ?? (mode === "fields" ? firstAttention : null) ?? data.last_section_key);

  const topBar = (
    <header className="sticky top-0 z-30 border-b bg-background/95 supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <BrandMark branding={data.branding} />
          <span className="hidden h-5 w-px bg-border sm:block" aria-hidden />
          <h1 className="hidden truncate text-sm text-muted-foreground sm:block">{schema.title}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {mode !== "none" ? <AutosaveIndicator status={saveStatus} onRetry={() => queue.retryNow()} /> : null}
          {mode !== "none" ? (
            <Button type="button" variant="outline" size="sm" onClick={saveAndExit} disabled={exiting}>
              {exiting ? <Spinner /> : <LogOutIcon aria-hidden />}
              <span className="hidden sm:inline">Save and exit</span>
              <span className="sm:hidden">Exit</span>
            </Button>
          ) : null}
        </div>
      </div>
    </header>
  );

  return (
    <>
      <FormRenderer
        schema={schema}
        answers={answers}
        onChange={onChange}
        adapter={adapter}
        errors={errors}
        canEdit={canEdit}
        files={files}
        registerFile={registerFile}
        scenarioTemplates={data.scenario_templates}
        calendarResult={calendarResult}
        initialSection={initialSection}
        onSectionChange={(k) => queue.setSection(k === REVIEW_KEY ? null : k)}
        brandColor={brandColor}
        topBar={topBar}
        attentionSections={attentionSections}
        reviewLabel={mode === "none" ? "Summary" : mode === "fields" ? "Review and resubmit" : "Review and submit"}
        renderBanner={(nav) => (
          <>
            {mode === "none" ? (
              <Alert className="mb-6">
                <LockIcon aria-hidden />
                <AlertTitle>{data.status === "approved" ? "Approved" : "Submitted"}</AlertTitle>
                <AlertDescription>
                  {data.submitted_at ? `Submitted ${formatDateTime(data.submitted_at)}. ` : null}
                  This form is read-only while our team reviews it. We will contact you if anything needs clarification.
                </AlertDescription>
              </Alert>
            ) : null}
            {mode === "fields" ? <ClarificationsPanel formId={formId} schema={schema} clarifications={data.clarifications} nav={nav} /> : null}
            {mode === "fields" && nav.current !== REVIEW_KEY && !attentionSections.has(nav.current) ? (
              <p className="mb-6 flex items-center gap-2 text-sm text-muted-foreground">
                <LockIcon className="size-4" aria-hidden />
                This section is read-only. Only the questions our team asked about can be changed.
              </p>
            ) : null}
          </>
        )}
        renderReview={(nav) =>
          mode === "none" ? (
            <div className="space-y-3">
              {visibleSections(schema, answers).map((s) => (
                <SectionSummary key={s.key} section={s} answers={answers} onEdit={() => nav.goTo(s.key)} editLabel="View" />
              ))}
            </div>
          ) : (
            <ReviewStep
              formId={formId}
              schema={schema}
              answers={answers}
              nav={nav}
              flush={() => queue.flush()}
              onErrors={setErrors}
              onSubmit={submit}
              submitting={submitting}
              resubmit={mode === "fields"}
              canSubmit={!conflict}
            />
          )
        }
      />

      <AlertDialog open={conflict}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>This form was changed somewhere else</AlertDialogTitle>
            <AlertDialogDescription>
              Your answers were updated in another window or on another device. Load the latest version, or keep editing: we will load the latest
              version and re-apply the changes you have not saved yet.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button type="button" variant="outline" disabled={resolving} onClick={() => resolveConflict(false)}>
              Reload latest version
            </Button>
            <Button type="button" disabled={resolving} onClick={() => resolveConflict(true)}>
              {resolving ? <Spinner /> : null}
              Keep editing
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
