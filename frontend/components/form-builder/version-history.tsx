"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Eye, GitBranch, History, RotateCcw } from "lucide-react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { FormPreview } from "@/components/forms/form-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, type Envelope } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { FormSchema } from "@/lib/types";
import { countRules } from "./schema-utils";
import { typeLabel, type TemplateVersion } from "./types";

const TONES = { published: "success", draft: "warning", superseded: "neutral" } as const;

export function VersionHistorySheet({
  open,
  onOpenChange,
  templateId,
  canRestore,
  onRestore,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  templateId: string;
  canRestore: boolean;
  onRestore: (schema: FormSchema) => void;
}) {
  const [viewing, setViewing] = useState<string | null>(null);
  return (
    <Sheet
      open={open}
      onOpenChange={(v) => {
        if (!v) setViewing(null);
        onOpenChange(v);
      }}
    >
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>Version history</SheetTitle>
          <SheetDescription>Published versions are immutable. Client-specific overrides are listed with their client.</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-6">
          {open && viewing ? (
            <VersionView templateId={templateId} versionId={viewing} canRestore={canRestore} onBack={() => setViewing(null)} onRestore={onRestore} />
          ) : open ? (
            <VersionList templateId={templateId} onView={setViewing} />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function VersionList({ templateId, onView }: { templateId: string; onView: (id: string) => void }) {
  const q = useQuery({
    queryKey: ["form-template", templateId, "versions"],
    queryFn: () => api.get<Envelope<TemplateVersion[]>>(`/form-templates/${templateId}/versions`).then((r) => r.data),
  });
  if (q.isLoading) return <SkeletonRows rows={4} />;
  if (q.isError) return <QueryError error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.data?.length) return <EmptyState icon={History} title="No versions yet" description="Versions appear here once the draft is saved." />;
  return (
    <ol className="divide-y rounded-lg border">
      {q.data.map((v) => (
        <li key={v.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">Version {v.version_number}</span>
              <StatusBadge status={v.status} tone={TONES[v.status as keyof typeof TONES] ?? "neutral"} />
              {v.client_id ? <Badge variant="outline">Client override</Badge> : null}
            </div>
            <p className="text-xs text-muted-foreground">
              {v.published_at ? `Published ${formatDateTime(v.published_at)}` : `Last edited ${formatDateTime(v.updated_at)}`}
              {typeof v.instances_count === "number" ? ` · ${v.instances_count} client form${v.instances_count === 1 ? "" : "s"}` : ""}
            </p>
            {v.notes ? <p className="mt-1 text-sm whitespace-pre-line">{v.notes}</p> : null}
          </div>
          <Button size="sm" variant="outline" onClick={() => onView(v.id)}>
            <Eye aria-hidden />
            View
          </Button>
        </li>
      ))}
    </ol>
  );
}

function VersionView({
  templateId,
  versionId,
  canRestore,
  onBack,
  onRestore,
}: {
  templateId: string;
  versionId: string;
  canRestore: boolean;
  onBack: () => void;
  onRestore: (schema: FormSchema) => void;
}) {
  const q = useQuery({
    queryKey: ["form-template", templateId, "versions", versionId],
    queryFn: () => api.get<Envelope<TemplateVersion>>(`/form-templates/${templateId}/versions/${versionId}`).then((r) => r.data),
  });
  const v = q.data;
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}>
        <ArrowLeft aria-hidden />
        All versions
      </Button>
      {q.isLoading ? (
        <SkeletonRows rows={6} />
      ) : q.isError || !v ? (
        <QueryError error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-medium">Version {v.version_number}</h3>
            <StatusBadge status={v.status} tone={TONES[v.status as keyof typeof TONES] ?? "neutral"} />
            <span className="text-xs text-muted-foreground">Read-only</span>
            {canRestore && v.schema && v.status !== "draft" ? (
              <ConfirmDialog
                trigger={
                  <Button size="sm" variant="outline" className="ml-auto">
                    <RotateCcw aria-hidden />
                    Copy into draft
                  </Button>
                }
                title={`Replace the draft with version ${v.version_number}?`}
                description="The current draft content is replaced by this version. Field ids are kept, so answers stay matched. You can publish the result as a new version."
                confirmLabel="Replace draft"
                onConfirm={() => onRestore(v.schema as FormSchema)}
              />
            ) : null}
          </div>
          {v.notes ? <p className="text-sm whitespace-pre-line text-muted-foreground">{v.notes}</p> : null}
          {v.schema ? (
            <Tabs defaultValue="structure">
              <TabsList>
                <TabsTrigger value="structure">Structure</TabsTrigger>
                <TabsTrigger value="preview">Preview</TabsTrigger>
              </TabsList>
              <TabsContent value="structure">
                <StructureView schema={v.schema} />
              </TabsContent>
              <TabsContent value="preview">
                <div className="rounded-lg border bg-secondary/40 p-2">
                  <FormPreview schema={v.schema} />
                </div>
              </TabsContent>
            </Tabs>
          ) : (
            <p className="text-sm text-muted-foreground">This version has no schema.</p>
          )}
        </>
      )}
    </div>
  );
}

function StructureView({ schema }: { schema: FormSchema }) {
  return (
    <ol className="space-y-3">
      {schema.sections.map((s, i) => (
        <li key={s.uid} className="rounded-lg border">
          <div className="border-b px-3 py-2">
            <p className="text-sm font-medium">
              {i + 1}. {s.title} <code className="ml-1 font-mono text-xs text-muted-foreground">{s.key}</code>
            </p>
            {s.settings?.optional ? <span className="text-xs text-muted-foreground">Optional</span> : null}
            {countRules(s.conditions) ? (
              <span className="ml-2 inline-flex items-center gap-1 text-xs text-muted-foreground">
                <GitBranch className="size-3" aria-hidden />
                Conditional
              </span>
            ) : null}
          </div>
          <ul className="divide-y">
            {s.fields.map((f) => (
              <li key={f.uid} className="px-3 py-2 text-sm">
                <span className={f.archived ? "text-muted-foreground line-through" : undefined}>{f.label}</span>
                {f.required ? <span className="ml-1 text-destructive">*</span> : null}
                <span className="ml-2 text-xs text-muted-foreground">
                  {typeLabel(f.type)} · <code className="font-mono">{f.key}</code>
                  {f.archived ? " · archived" : ""}
                  {countRules(f.conditions) ? " · conditional" : ""}
                </span>
                {f.fields?.length ? (
                  <ul className="mt-1 ml-4 list-disc pl-4 text-xs text-muted-foreground">
                    {f.fields.map((c) => (
                      <li key={c.uid}>
                        {c.label} ({typeLabel(c.type)}, <code className="font-mono">{c.key}</code>)
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
            {s.fields.length === 0 ? <li className="px-3 py-2 text-sm text-muted-foreground">No fields</li> : null}
          </ul>
        </li>
      ))}
    </ol>
  );
}
