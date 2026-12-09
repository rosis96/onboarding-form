"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Monitor, Smartphone, TriangleAlert } from "lucide-react";
import { FormPreview } from "@/components/forms/form-preview";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api, ApiError, errorMessage, type Envelope } from "@/lib/api";
import type { FormSchema } from "@/lib/types";
import { cn } from "@/lib/utils";
import { mapServerErrors, findField } from "./schema-utils";

export function PreviewDialog({
  open,
  onOpenChange,
  templateId,
  schema,
  canValidate,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  templateId: string;
  schema: FormSchema;
  canValidate: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Preview</DialogTitle>
          <DialogDescription>How clients see the current draft. Answers entered here are not saved.</DialogDescription>
        </DialogHeader>
        {open ? <PreviewBody templateId={templateId} schema={schema} canValidate={canValidate} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function PreviewBody({ templateId, schema, canValidate }: { templateId: string; schema: FormSchema; canValidate: boolean }) {
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  // Snapshot the schema when the preview opens; the server normalises it exactly as a save would.
  const [snapshot] = useState(schema);
  const normalized = useQuery({
    queryKey: ["form-template", templateId, "preview", snapshot],
    queryFn: () => api.post<Envelope<{ schema: FormSchema }>>(`/form-templates/${templateId}/preview`, { schema: snapshot }).then((r) => r.data.schema),
    enabled: canValidate,
    retry: false,
    gcTime: 0,
  });

  const serverIssues =
    normalized.error instanceof ApiError && normalized.error.status === 422 ? mapServerErrors(normalized.error.errors, snapshot) : [];
  const rendered = normalized.data ?? snapshot;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup type="single" variant="outline" size="sm" value={device} onValueChange={(v) => v && setDevice(v as "desktop" | "mobile")} aria-label="Preview width">
          <ToggleGroupItem value="desktop" aria-label="Desktop width">
            <Monitor aria-hidden />
            Desktop
          </ToggleGroupItem>
          <ToggleGroupItem value="mobile" aria-label="Mobile width">
            <Smartphone aria-hidden />
            Mobile
          </ToggleGroupItem>
        </ToggleGroup>
        {canValidate ? (
          <span className="text-xs text-muted-foreground" role="status">
            {normalized.isFetching ? "Validating with the server…" : normalized.isSuccess ? "Validated and normalised by the server." : null}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">Server validation requires the “Manage form templates” permission.</span>
        )}
      </div>

      {serverIssues.length ? (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden />
          <AlertTitle>The server rejected this schema</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {serverIssues.map((i, n) => {
                const section = snapshot.sections.find((s) => s.uid === i.sectionUid);
                const field = i.fieldUid ? findField(snapshot, i.fieldUid)?.field : null;
                return (
                  <li key={n}>
                    {[section?.title, field?.label].filter(Boolean).join(" › ")}
                    {section || field ? ": " : ""}
                    {i.message}
                  </li>
                );
              })}
            </ul>
            <p className="mt-1">Showing the unvalidated draft below.</p>
          </AlertDescription>
        </Alert>
      ) : normalized.isError ? (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden />
          <AlertTitle>Server validation failed</AlertTitle>
          <AlertDescription>{errorMessage(normalized.error)} Showing the unvalidated draft below.</AlertDescription>
        </Alert>
      ) : null}

      {canValidate && normalized.isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <div className={cn("mx-auto rounded-lg border bg-secondary/40 p-2 sm:p-4", device === "mobile" ? "max-w-[390px]" : "w-full")}>
          <FormPreview schema={rendered} />
        </div>
      )}
    </div>
  );
}
