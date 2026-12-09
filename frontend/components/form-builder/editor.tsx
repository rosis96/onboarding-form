"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Eye, History, Lock, Settings2, Trash2, Upload } from "lucide-react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, errorMessage, type Envelope } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { humanize } from "@/lib/format";
import type { FieldType, FormField, FormSchema } from "@/lib/types";
import { Canvas } from "./canvas";
import type { EditorOps, Selection } from "./editor-ops";
import { Inspector } from "./inspector";
import { IssuesPanel } from "./issues-panel";
import { Outline } from "./outline";
import { PreviewDialog } from "./preview-dialog";
import { PublishDialog } from "./publish-dialog";
import { SaveIndicator, type SaveStatus } from "./save-indicator";
import {
  arrayMove,
  cloneWithNewUids,
  createField,
  createSection,
  findField,
  hydrateSchema,
  insertChild,
  insertField,
  keysByUid,
  mapServerErrors,
  moveField,
  removeField,
  sectionKeys,
  topLevelKeys,
  uniqueKey,
  updateField,
  updateSection,
  validateSchema,
  type Issue,
} from "./schema-utils";
import { TemplateSettingsDialog } from "./template-dialogs";
import { FIELD_CATEGORIES, type BuilderMeta, type TemplateDetail } from "./types";
import { VersionHistorySheet } from "./version-history";


const FALLBACK_META: BuilderMeta = {
  field_types: FIELD_CATEGORIES.flatMap((c) => c.types.map((t) => t.type)),
  operators: ["equals", "not_equals", "contains", "not_contains", "greater_than", "less_than", "is_empty", "is_not_empty", "includes_option"],
  scenario_templates: [],
};

export function TemplateEditor({ templateId }: { templateId: string }) {
  const { can, isLoading: authLoading } = useAuth();
  const [session, setSession] = useState(0);
  const template = useQuery({
    queryKey: ["form-template", templateId],
    queryFn: () => api.get<Envelope<TemplateDetail>>(`/form-templates/${templateId}`).then((r) => r.data),
    refetchOnWindowFocus: false,
  });
  const meta = useQuery({
    queryKey: ["form-templates", "meta"],
    queryFn: () => api.get<Envelope<BuilderMeta>>("/form-templates/meta").then((r) => r.data),
    staleTime: 10 * 60_000,
  });

  const reload = useCallback(async () => {
    await template.refetch();
    setSession((s) => s + 1);
  }, [template]);

  if (template.isLoading || authLoading || meta.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-4 lg:grid-cols-[260px_1fr_340px]">
          <SkeletonRows rows={8} />
          <SkeletonRows rows={5} />
          <SkeletonRows rows={6} />
        </div>
      </div>
    );
  }
  if (template.isError || !template.data) {
    return (
      <div className="space-y-4">
        <BackLink />
        <QueryError error={template.error} onRetry={() => void template.refetch()} />
      </div>
    );
  }

  return (
    <EditorWorkspace
      key={session}
      template={template.data}
      meta={meta.data ?? FALLBACK_META}
      metaFailed={meta.isError}
      canManage={can("templates.manage")}
      onReload={reload}
    />
  );
}

function BackLink({ onClick }: { onClick?: (e: React.MouseEvent) => void }) {
  return (
    <Button variant="ghost" size="sm" asChild className="-ml-2">
      <Link href="/admin/form-builder" onClick={onClick}>
        <ArrowLeft aria-hidden />
        All templates
      </Link>
    </Button>
  );
}

function EditorWorkspace({
  template,
  meta,
  metaFailed,
  canManage,
  onReload,
}: {
  template: TemplateDetail;
  meta: BuilderMeta;
  metaFailed: boolean;
  canManage: boolean;
  onReload: () => Promise<void>;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const readOnly = !canManage || template.status === "archived";

  const [schema, setSchema] = useState<FormSchema>(() =>
    hydrateSchema(template.draft_version?.schema ?? template.published_version?.schema, template.kind),
  );
  const [selection, setSelection] = useState<Selection>(() =>
    schema.sections[0] ? { kind: "section", uid: schema.sections[0].uid } : { kind: "form" },
  );
  const [autoKeys, setAutoKeys] = useState<Set<string>>(() => new Set());
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [serverIssues, setServerIssues] = useState<Issue[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [hasDraft, setHasDraft] = useState(!!template.draft_version);
  const [draftNumber, setDraftNumber] = useState(template.draft_version?.version_number ?? null);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  const schemaRef = useRef(schema);
  const revisionRef = useRef(0);
  const baseRef = useRef<string | null>(template.draft_version?.updated_at ?? null);
  const savingRef = useRef<Promise<boolean> | null>(null);

  const publishedKeys = useMemo(() => keysByUid(template.published_version?.schema), [template.published_version]);
  const localIssues = useMemo(() => validateSchema(schema, meta.operators), [schema, meta.operators]);
  const blocking = localIssues.filter((i) => i.severity === "error");
  const issues = useMemo(() => [...serverIssues, ...localIssues], [serverIssues, localIssues]);

  /* ---------------- mutation of local state ---------------- */

  const change = useCallback(
    (fn: (s: FormSchema) => FormSchema) => {
      if (readOnly) return;
      const next = fn(schemaRef.current);
      if (next === schemaRef.current) return;
      schemaRef.current = next;
      revisionRef.current += 1;
      setSchema(next);
      setDirty(true);
    },
    [readOnly],
  );

  /* ---------------- autosave ---------------- */

  const save = useCallback(async (): Promise<boolean> => {
    if (savingRef.current) {
      await savingRef.current;
    }
    const snapshot = schemaRef.current;
    const revision = revisionRef.current;
    if (validateSchema(snapshot, meta.operators).some((i) => i.severity === "error")) {
      setStatus("invalid");
      return false;
    }
    const run = (async () => {
      setStatus("saving");
      try {
        const res = await api.put<Envelope<TemplateDetail>>(`/form-templates/${template.id}/draft`, {
          schema: snapshot,
          base_updated_at: baseRef.current,
        });
        baseRef.current = res.data.draft_version?.updated_at ?? null;
        setHasDraft(!!res.data.draft_version);
        setDraftNumber(res.data.draft_version?.version_number ?? null);
        queryClient.setQueryData<TemplateDetail>(["form-template", template.id], (old) => (old ? { ...old, ...res.data } : res.data));
        setServerIssues([]);
        setSaveError(null);
        setSavedAt(new Date());
        if (revisionRef.current === revision) {
          setDirty(false);
          setStatus("saved");
        } else {
          setStatus("dirty");
        }
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          setStatus("conflict");
          setSaveError(e.message);
        } else if (e instanceof ApiError && e.status === 422 && Object.keys(e.errors).length) {
          setServerIssues(mapServerErrors(e.errors, snapshot));
          setStatus("error");
          setSaveError("The server rejected this draft.");
        } else {
          setStatus("error");
          setSaveError(errorMessage(e));
        }
        return false;
      }
    })();
    savingRef.current = run;
    const ok = await run;
    savingRef.current = null;
    return ok;
  }, [meta.operators, queryClient, template.id]);

  const conflict = status === "conflict";
  useEffect(() => {
    if (!dirty || readOnly || conflict) return;
    const timer = setTimeout(() => void save(), 1200);
    return () => clearTimeout(timer);
  }, [schema, dirty, readOnly, conflict, save]);

  /* ---------------- unsaved changes guard ---------------- */

  const unsaved = dirty || status === "saving";
  useEffect(() => {
    if (!unsaved) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement | null)?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.origin !== window.location.origin) return;
      if (anchor.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      setPendingHref(anchor.pathname + anchor.search);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [unsaved]);

  /* ---------------- structure operations ---------------- */

  const selectedField = selection.kind === "field" ? findField(schema, selection.uid) : null;
  const activeSectionUid =
    selection.kind === "section" ? selection.uid : selectedField ? schema.sections[selectedField.loc.sIdx]?.uid : null;
  const activeSection = schema.sections.find((s) => s.uid === activeSectionUid) ?? null;

  const ops = useMemo<EditorOps>(
    () => ({
      addSection: () => {
        const section = createSection(sectionKeys(schemaRef.current), schemaRef.current.sections.length);
        change((s) => ({ ...s, sections: [...s.sections, section] }));
        setSelection({ kind: "section", uid: section.uid });
      },
      deleteSection: (uid: string) => {
        const remaining = schemaRef.current.sections.filter((s) => s.uid !== uid);
        change((s) => ({ ...s, sections: s.sections.filter((x) => x.uid !== uid) }));
        setSelection(remaining[0] ? { kind: "section", uid: remaining[0].uid } : { kind: "form" });
      },
      moveSection: (from: number, to: number) => change((s) => ({ ...s, sections: arrayMove(s.sections, from, to) })),
      updateSection: (uid, patch) =>
        change((s) => updateSection(s, uid, (x) => ({ ...x, ...patch }))),
      updateForm: (patch: Partial<FormSchema>) => change((s) => ({ ...s, ...patch })),
      addField: (sectionUid: string, type: FieldType, index?: number) => {
        const field = createField(type, topLevelKeys(schemaRef.current));
        const section = schemaRef.current.sections.find((s) => s.uid === sectionUid);
        change((s) => insertField(s, sectionUid, index ?? section?.fields.length ?? 0, field));
        setAutoKeys((prev) => new Set(prev).add(field.uid));
        setSelection({ kind: "field", uid: field.uid });
      },
      addChild: (groupUid: string, type: FieldType) => {
        const group = findField(schemaRef.current, groupUid)?.field;
        const child = createField(type, new Set((group?.fields ?? []).map((c) => c.key)));
        change((s) => insertChild(s, groupUid, group?.fields?.length ?? 0, child));
        setAutoKeys((prev) => new Set(prev).add(child.uid));
        setSelection({ kind: "field", uid: child.uid });
      },
      duplicateField: (uid: string) => {
        const found = findField(schemaRef.current, uid);
        if (!found) return;
        const copy = cloneWithNewUids(found.field);
        copy.label = `${found.field.label} (copy)`;
        if (found.parent) {
          copy.key = uniqueKey(`${found.field.key}_copy`, new Set((found.parent.fields ?? []).map((c) => c.key)));
          change((s) => insertChild(s, found.parent!.uid, (found.loc.cIdx ?? 0) + 1, copy));
        } else {
          copy.key = uniqueKey(`${found.field.key}_copy`, topLevelKeys(schemaRef.current));
          change((s) => insertField(s, s.sections[found.loc.sIdx].uid, found.loc.fIdx + 1, copy));
        }
        setSelection({ kind: "field", uid: copy.uid });
      },
      setArchived: (uid: string, archived: boolean) => change((s) => updateField(s, uid, (f) => ({ ...f, archived }))),
      deleteField: (uid: string) => {
        const found = findField(schemaRef.current, uid);
        change((s) => removeField(s, uid));
        if (found?.parent) setSelection({ kind: "field", uid: found.parent.uid });
        else if (found) setSelection({ kind: "section", uid: schemaRef.current.sections[found.loc.sIdx]?.uid ?? "" });
      },
      moveFieldTo: (uid: string, sectionUid: string, index: number) => change((s) => moveField(s, uid, sectionUid, index)),
      moveFieldBy: (uid: string, delta: number) => {
        const found = findField(schemaRef.current, uid);
        if (!found) return;
        if (found.parent) {
          const list = found.parent.fields ?? [];
          const to = (found.loc.cIdx ?? 0) + delta;
          if (to < 0 || to >= list.length) return;
          change((s) => updateField(s, found.parent!.uid, (g) => ({ ...g, fields: arrayMove(g.fields ?? [], found.loc.cIdx ?? 0, to) })));
        } else {
          const section = schemaRef.current.sections[found.loc.sIdx];
          const to = found.loc.fIdx + delta;
          if (to < 0 || to >= section.fields.length) return;
          change((s) => updateSection(s, section.uid, (x) => ({ ...x, fields: arrayMove(x.fields, found.loc.fIdx, to) })));
        }
      },
      reorderChildren: (groupUid: string, from: number, to: number) =>
        change((s) => updateField(s, groupUid, (g) => ({ ...g, fields: arrayMove(g.fields ?? [], from, to) }))),
      updateField: (uid: string, fn: (f: FormField) => FormField) => change((s) => updateField(s, uid, fn)),
      stopAutoKey: (uid: string) =>
        setAutoKeys((prev) => {
          if (!prev.has(uid)) return prev;
          const next = new Set(prev);
          next.delete(uid);
          return next;
        }),
      restoreSchema: (next: FormSchema) => {
        const hydrated = hydrateSchema(next, template.kind);
        change(() => hydrated);
        setSelection(hydrated.sections[0] ? { kind: "section", uid: hydrated.sections[0].uid } : { kind: "form" });
      },
    }),
    [change, template.kind],
  );

  /* ---------------- publish / discard ---------------- */

  const publish = async (notes: string) => {
    if (dirty || status === "saving") {
      const ok = await save();
      if (!ok) {
        toast.error("Fix the problems in this draft before publishing.");
        throw new Error("not saved");
      }
    }
    try {
      const res = await api.post<Envelope<TemplateDetail>>(`/form-templates/${template.id}/publish`, { notes: notes.trim() || null });
      baseRef.current = null;
      setHasDraft(false);
      setDraftNumber(null);
      queryClient.setQueryData<TemplateDetail>(["form-template", template.id], (old) => (old ? { ...old, ...res.data } : res.data));
      void queryClient.invalidateQueries({ queryKey: ["form-templates"] });
      void queryClient.invalidateQueries({ queryKey: ["form-template", template.id, "versions"] });
      toast.success(`Published version ${res.data.published_version?.version_number ?? ""}`.trim());
      await onReload();
    } catch (e) {
      if (e instanceof ApiError && e.status === 422 && Object.keys(e.errors).length) {
        setServerIssues(mapServerErrors(e.errors, schemaRef.current));
      }
      toast.error(errorMessage(e));
      throw e;
    }
  };

  const canDiscardServer = hasDraft && !!template.published_version;
  const discard = async () => {
    if (canDiscardServer) {
      try {
        await api.delete(`/form-templates/${template.id}/draft`);
        void queryClient.invalidateQueries({ queryKey: ["form-templates"] });
        void queryClient.invalidateQueries({ queryKey: ["form-template", template.id, "versions"] });
      } catch (e) {
        toast.error(errorMessage(e));
        throw e;
      }
    }
    setDirty(false);
    toast.success("Draft discarded");
    await onReload();
  };

  const canPublish = !readOnly && (hasDraft || dirty) && blocking.length === 0 && status !== "conflict";
  const versionLabel = hasDraft
    ? `Draft v${draftNumber ?? ""}`
    : template.published_version
      ? `Published v${template.published_version.version_number}`
      : "Unpublished";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <BackLink />
        <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-medium tracking-tight">{template.name}</h1>
              <Badge variant="outline">{humanize(template.kind)}</Badge>
              <StatusBadge status={hasDraft || dirty ? "draft" : "published"} tone={hasDraft || dirty ? "warning" : template.published_version ? "success" : "neutral"} label={versionLabel} />
              {template.status === "archived" ? <StatusBadge status="archived" /> : null}
            </div>
            {!readOnly ? (
              <SaveIndicator
                status={status}
                dirty={dirty}
                savedAt={savedAt}
                hasDraft={hasDraft}
                blockingCount={blocking.length}
                error={saveError}
                onRetry={() => void save()}
                onReload={() => void onReload()}
              />
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setPreviewOpen(true)}>
              <Eye aria-hidden />
              Preview
            </Button>
            <Button variant="outline" size="sm" onClick={() => setHistoryOpen(true)}>
              <History aria-hidden />
              Versions
            </Button>
            {canManage ? (
              <Button variant="outline" size="sm" onClick={() => setSettingsOpen(true)}>
                <Settings2 aria-hidden />
                Settings
              </Button>
            ) : null}
            {!readOnly ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDiscardOpen(true)}
                  disabled={!(canDiscardServer || (dirty && !hasDraft))}
                  title={
                    hasDraft && !template.published_version
                      ? "This template has never been published, so its draft cannot be discarded."
                      : undefined
                  }
                >
                  <Trash2 aria-hidden />
                  Discard draft
                </Button>
                <Button size="sm" onClick={() => setPublishOpen(true)} disabled={!canPublish}>
                  <Upload aria-hidden />
                  Publish
                </Button>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {readOnly ? (
        <Alert>
          <Lock aria-hidden />
          <AlertTitle>Read-only</AlertTitle>
          <AlertDescription>
            {!canManage
              ? "You can view this template, but editing requires the “Manage form templates” permission."
              : "This template is archived. Restore it from Settings to edit it."}
          </AlertDescription>
        </Alert>
      ) : null}
      {metaFailed ? (
        <Alert>
          <AlertTitle>Field catalogue unavailable</AlertTitle>
          <AlertDescription>The builder metadata could not be loaded; the built-in field catalogue is used instead.</AlertDescription>
        </Alert>
      ) : null}
      {hasDraft && !template.published_version && !readOnly ? (
        <p className="text-sm text-muted-foreground">This template has never been published. Clients receive it only after you publish.</p>
      ) : null}

      <IssuesPanel
        issues={issues}
        schema={schema}
        onSelect={(issue) =>
          setSelection(issue.fieldUid ? { kind: "field", uid: issue.fieldUid } : issue.sectionUid ? { kind: "section", uid: issue.sectionUid } : { kind: "form" })
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(220px,260px)_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_340px]">
        <Outline
          schema={schema}
          selection={selection}
          onSelect={setSelection}
          issues={issues}
          readOnly={readOnly}
          onAddSection={ops.addSection}
          onMoveSection={ops.moveSection}
          onMoveField={ops.moveFieldTo}
        />
        <Canvas
          schema={schema}
          section={activeSection}
          selection={selection}
          onSelect={setSelection}
          issues={issues}
          readOnly={readOnly}
          meta={meta}
          publishedKeys={publishedKeys}
          ops={ops}
        />
        <div className="lg:col-span-2 xl:col-span-1">
          <Inspector
            schema={schema}
            selected={selectedField}
            readOnly={readOnly}
            meta={meta}
            issues={issues}
            publishedKeys={publishedKeys}
            autoKey={selectedField ? autoKeys.has(selectedField.field.uid) : false}
            ops={ops}
          />
        </div>
      </div>

      <PreviewDialog open={previewOpen} onOpenChange={setPreviewOpen} templateId={template.id} schema={schema} canValidate={canManage} />
      <VersionHistorySheet
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        templateId={template.id}
        canRestore={!readOnly}
        onRestore={(s) => {
          ops.restoreSchema(s);
          setHistoryOpen(false);
          toast.success("Version copied into the draft");
        }}
      />
      {canManage ? <TemplateSettingsDialog template={template} open={settingsOpen} onOpenChange={setSettingsOpen} /> : null}
      <PublishDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        nextVersion={draftNumber ?? (template.published_version?.version_number ?? 0) + 1}
        instancesCount={template.instances_count}
        warnings={localIssues.filter((i) => i.severity === "warning").length}
        onPublish={publish}
      />
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        destructive
        title="Discard the draft?"
        description={
          canDiscardServer
            ? "All unpublished changes are deleted and the editor returns to the published version. This cannot be undone."
            : "Your unsaved changes are dropped and the editor reloads the last saved state."
        }
        confirmLabel="Discard draft"
        onConfirm={discard}
      />
      <ConfirmDialog
        open={pendingHref !== null}
        onOpenChange={(v) => !v && setPendingHref(null)}
        destructive
        title="Leave with unsaved changes?"
        description={
          blocking.length
            ? `This draft has ${blocking.length} problem${blocking.length === 1 ? "" : "s"} and has not been saved. Leaving discards your latest changes.`
            : "Your latest changes have not been saved yet. Leaving discards them."
        }
        confirmLabel="Leave without saving"
        onConfirm={() => {
          const href = pendingHref;
          setDirty(false);
          setPendingHref(null);
          if (href) router.push(href);
        }}
      />
    </div>
  );
}
